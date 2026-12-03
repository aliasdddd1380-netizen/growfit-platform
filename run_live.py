"""GrowFit live engine: watch, validate and activate on one fixed port."""
import argparse
from contextlib import closing
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time

from dev_watch import ASSETS, BRANCH, command, save
from run_dev import check_database, healthy, reserve, stop_worker

ROOT = Path(__file__).resolve().parent


def database_files(root):
    files = [root / 'backend/db.py', *sorted((root / 'backend/migrations').glob('*.sql'))]
    return {str(p.relative_to(root)): p.read_bytes() for p in files}


def backup_database(db, directory):
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd, name = tempfile.mkstemp(prefix='backup-', suffix='.sqlite3', dir=directory)
    os.close(fd)
    path = Path(name)
    try:
        with closing(sqlite3.connect(db.as_uri() + '?mode=ro', uri=True)) as src, \
             closing(sqlite3.connect(path)) as dest:
            src.backup(dest)
            if dest.execute('PRAGMA quick_check').fetchall() != [('ok',)]:
                raise RuntimeError('Backup integrity check failed')
        return path
    except BaseException:
        path.unlink(missing_ok=True)
        raise


def launch(root, db, listener):
    return subprocess.Popen([sys.executable, '-m', 'uvicorn', 'app:app',
                             '--fd', str(listener.fileno()),
                             '--forwarded-allow-ips', '127.0.0.1',
                             '--timeout-graceful-shutdown', '8'],
                            cwd=root / 'backend', env=dict(os.environ, GROWFIT_DB_PATH=str(db)),
                            pass_fds=(listener.fileno(),))


def ready_worker(root, db, listener, stopped, timeout=30):
    worker = launch(root, db, listener)
    try:
        deadline = time.monotonic() + timeout
        while not stopped.is_set() and worker.poll() is None and time.monotonic() < deadline:
            if healthy(listener.getsockname()[1]) and worker.poll() is None:
                return worker
            stopped.wait(.25)
        raise RuntimeError('Worker readiness failed')
    except BaseException:
        stop_worker(worker)
        raise


class Controller:
    def __init__(self, state, db, listener, stopped, baseline=ROOT):
        self.state, self.db = state.resolve(), db.resolve()
        self.listener, self.stopped = listener, stopped
        self.baseline = baseline.resolve()
        self.record = self.state / 'active.json'
        self.status = json.loads(self.record.read_text()) if self.record.exists() else {}
        self.worker = None

    def candidate(self, sha, path):
        root = Path(path).resolve()
        if not re.fullmatch(r'[0-9a-f]{40}', sha) or root.parent != self.state:
            raise RuntimeError('Invalid candidate location or SHA')
        if command(root, 'git', 'rev-parse', 'HEAD') != sha:
            raise RuntimeError('Candidate SHA mismatch')
        if any(not (root / 'source/dist' / name).is_file() or not (root / 'source/dist' / name).stat().st_size for name in ASSETS):
            raise RuntimeError('Incomplete candidate assets')
        return root

    def guard(self, root, old):
        check_database(root, self.db)
        if database_files(root) != database_files(old or self.baseline):
            raise RuntimeError('Database code or migration files changed; manual review required')

    def persist(self, **changes):
        updated = dict(self.status, **changes)
        save(self.record, updated)
        self.status = updated

    def restore_active(self):
        if self.status.get('active_sha'):
            root = self.candidate(self.status['active_sha'], self.status['active_path'])
            check_database(root, self.db)
            self.worker = ready_worker(root, self.db, self.listener, self.stopped)

    def activate(self, sha, path):
        if sha in (self.status.get('active_sha'), self.status.get('attempted_sha')):
            return False
        old = self.candidate(self.status['active_sha'], self.status['active_path']) if self.status.get('active_sha') else None
        stage = 'validation'
        try:
            root = self.candidate(sha, path)
            self.guard(root, old)
            stage = 'isolated readiness'
            with tempfile.TemporaryDirectory(prefix='probe-', dir=self.state) as tmp, reserve('127.0.0.1', 0) as sock:
                probe = ready_worker(root, Path(tmp) / 'probe.sqlite3', sock, self.stopped)
                stop_worker(probe)
            stage = 'backup'
            backup = backup_database(self.db, self.state / 'backups')
            self.guard(root, old)
            stage = 'activation'
            if self.worker:
                stop_worker(self.worker)
                self.worker = None
            self.worker = ready_worker(root, self.db, self.listener, self.stopped)
            self.persist(active_sha=sha, active_path=str(root), attempted_sha=sha,
                         state='HEALTHY', error=None, backup=str(backup))
            return True
        except (OSError, RuntimeError, ValueError, sqlite3.Error, subprocess.SubprocessError):
            if stage == 'activation':
                if self.worker:
                    stop_worker(self.worker)
                    self.worker = None
                if old and not self.stopped.is_set():
                    check_database(old, self.db)
                    self.worker = ready_worker(old, self.db, self.listener, self.stopped)
            self.persist(attempted_sha=sha, state='KEEP_ACTIVE' if self.worker else 'NOT_READY', error=stage + ' failed')
            return False

    def run(self, watcher=None):
        self.restore_active()
        misses = 0
        failures = 0
        while not self.stopped.is_set():
            if watcher is not None:
                watcher.ensure_running()
            path = self.state / 'status.json'
            if path.exists():
                data = json.loads(path.read_text())
                if data.get('state') == 'PREPARED':
                    if self.activate(data['prepared_sha'], data['prepared_path']):
                        misses = failures = 0
            if self.worker:
                if self.worker.poll() is None and healthy(self.listener.getsockname()[1]):
                    misses = 0
                else:
                    misses += 1
                if misses >= 3:
                    stop_worker(self.worker)
                    self.worker = None
                    failures += 1
                    if failures >= 3:
                        raise RuntimeError('Active worker failed repeatedly')
                    self.restore_active()
                    misses = 0
            self.stopped.wait(2)


class WatchProcess:
    def __init__(self, state, branch, interval):
        self.state, self.branch, self.interval = state, branch, interval
        self.proc = None
        self.retry_at = 0

    def ensure_running(self):
        if self.proc is not None and self.proc.poll() is None:
            return
        if time.monotonic() < self.retry_at:
            return
        self.retry_at = time.monotonic() + 30
        try:
            self.proc = subprocess.Popen([sys.executable, str(ROOT / 'dev_watch.py'),
                                          '--state-dir', str(self.state), '--branch', self.branch,
                                          '--interval', str(self.interval)], cwd=ROOT,
                                         start_new_session=True)
        except OSError as exc:
            print(f'Watcher unavailable: {type(exc).__name__}', flush=True)

    def stop(self):
        if self.proc is None:
            return
        # Stop the process group, including an in-progress build or test.
        try:
            os.killpg(self.proc.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
        try:
            self.proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            os.killpg(self.proc.pid, signal.SIGKILL)
            self.proc.wait()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    key = hashlib.sha256(str(ROOT).encode()).hexdigest()[:12]
    parser.add_argument('--state-dir', type=Path, default=Path(os.environ.get('GF_DEV_STATE_DIR', str(Path.home() / '.growfit-dev' / key))))
    parser.add_argument('--db', type=Path, default=Path(os.environ.get('GROWFIT_DB_PATH', ROOT / 'backend/data/growfit.sqlite3')))
    parser.add_argument('--port', type=int, default=int(os.environ.get('GF_DEV_PORT', '8010')))
    parser.add_argument('--branch', default=os.environ.get('GF_DEV_BRANCH', BRANCH))
    parser.add_argument('--interval', type=int, default=int(os.environ.get('GF_DEV_POLL_SECONDS', '20')))
    parser.add_argument('--no-watch', action='store_true', help='Use a separately prepared candidate only')
    parser.add_argument('--host', choices=['127.0.0.1', '0.0.0.0'], default='127.0.0.1')
    args = parser.parse_args()
    state, db = args.state_dir.resolve(), args.db.resolve()
    if state.is_relative_to(ROOT) or db.is_relative_to(state) or not db.is_file():
        parser.error('Use existing database outside release state and state outside checkout')
    if not 1 <= args.port <= 65535 or args.interval < 5:
        parser.error('Invalid port or interval (minimum 5 seconds)')
    state.mkdir(mode=0o700, parents=True, exist_ok=True)
    if state.stat().st_mode & 0o077:
        parser.error('State directory must be private (chmod 700)')
    stopped = threading.Event()
    for sig in (signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, lambda *_: stopped.set())
    try:
        with (state / 'live.lock').open('a') as lock, db.with_suffix(db.suffix + '.live.lock').open('a') as db_lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            fcntl.flock(db_lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            with reserve(args.host, args.port) as sock:
                controller = Controller(state, db, sock, stopped)
                watcher = None if args.no_watch else WatchProcess(state, args.branch, args.interval)
                try:
                    controller.run(watcher)
                finally:
                    if watcher:
                        watcher.stop()
                    if controller.worker:
                        stop_worker(controller.worker)
    except (OSError, RuntimeError, sqlite3.Error) as exc:
        print(f'GrowFit live engine stopped: {exc}', file=sys.stderr, flush=True)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
