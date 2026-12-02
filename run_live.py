"""Phase 3: activate prepared releases on one reserved socket; never restore a live DB."""
import argparse
from contextlib import closing
import fcntl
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

from dev_watch import ASSETS, command, save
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

    def run(self):
        self.restore_active()
        misses = 0
        failures = 0
        while not self.stopped.is_set():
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--state-dir', type=Path, required=True)
    parser.add_argument('--db', type=Path, required=True)
    parser.add_argument('--port', type=int, default=8010)
    parser.add_argument('--host', choices=['127.0.0.1', '0.0.0.0'], default='127.0.0.1')
    args = parser.parse_args()
    state, db = args.state_dir.resolve(), args.db.resolve()
    if state.is_relative_to(ROOT) or db.is_relative_to(state) or not db.is_file():
        parser.error('Use existing database outside release state and state outside checkout')
    if not 1 <= args.port <= 65535:
        parser.error('Invalid port')
    state.mkdir(mode=0o700, parents=True, exist_ok=True)
    if state.stat().st_mode & 0o077:
        parser.error('State directory must be private (chmod 700)')
    stopped = threading.Event()
    for sig in (signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, lambda *_: stopped.set())
    with (state / 'live.lock').open('a') as lock, db.with_suffix(db.suffix + '.live.lock').open('a') as db_lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        fcntl.flock(db_lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        with reserve(args.host, args.port) as sock:
            controller = Controller(state, db, sock, stopped)
            try:
                controller.run()
            finally:
                if controller.worker:
                    stop_worker(controller.worker)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
