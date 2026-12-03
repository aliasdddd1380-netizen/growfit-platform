"""GrowFit Phase 1 supervisor for Linux/Codespaces; no automatic deploy."""
import argparse
import ast
from contextlib import closing
import json
import os
from pathlib import Path
import signal
import socket
import sqlite3
import subprocess
import sys
import threading
import time
from urllib.request import build_opener, ProxyHandler

ROOT = Path(__file__).resolve().parent
HTTP = build_opener(ProxyHandler({}))


def reserve(host, port):
    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        listener.bind((host, port))
        listener.listen(128)
        return listener
    except OSError:
        listener.close()
        raise


def check_database(root, db):
    if not db.is_file():
        raise RuntimeError('Database missing; initialize explicitly before using supervisor')
    tree = ast.parse((root / 'backend/db.py').read_text(encoding='utf-8'))
    expected = next((ast.literal_eval(n.value) for n in tree.body
                     if isinstance(n, ast.Assign) and any(isinstance(t, ast.Name)
                     and t.id == 'SCHEMA_VERSION' for t in n.targets)), None)
    with closing(sqlite3.connect(db.as_uri() + '?mode=ro', uri=True)) as con:
        actual = con.execute('PRAGMA user_version').fetchone()[0]
    if expected is None or actual != expected:
        raise RuntimeError(f'Schema mismatch: database={actual}, code={expected}; migration blocked')


def healthy(port):
    try:
        for endpoint, expected in [('health', 'ok'), ('ready', 'ready')]:
            with HTTP.open(f'http://127.0.0.1:{port}/api/v1/{endpoint}', timeout=1) as response:
                if response.status != 200 or json.load(response).get('status') != expected:
                    return False
        return True
    except (OSError, ValueError, AttributeError):
        return False


def stop_worker(worker):
    if worker.poll() is None:
        worker.terminate()
        try:
            worker.wait(timeout=10)
        except subprocess.TimeoutExpired:
            worker.kill()
            worker.wait()


def supervise(listener, root, db, stopped):
    port = listener.getsockname()[1]
    env = dict(os.environ, GROWFIT_DB_PATH=str(db))
    failures = 0
    while not stopped.is_set():
        check_database(root, db)
        worker = subprocess.Popen([sys.executable, '-m', 'uvicorn', 'app:app',
                                   '--fd', str(listener.fileno()),
                                   '--forwarded-allow-ips', '127.0.0.1',
                                   '--timeout-graceful-shutdown', '8'],
                                  cwd=root / 'backend', env=env,
                                  pass_fds=(listener.fileno(),))
        started = time.monotonic()
        ready_at = None
        misses = 0
        try:
            while not stopped.is_set() and worker.poll() is None:
                if healthy(port):
                    misses = 0
                    if ready_at is None:
                        ready_at = time.monotonic()
                        print(f'GrowFit READY on fixed port {port}', flush=True)
                else:
                    misses += 1
                    if (ready_at is None and time.monotonic() - started > 30) or (ready_at is not None and misses >= 3):
                        print('Worker health check failed', flush=True)
                        break
                stopped.wait(1)
        finally:
            stop_worker(worker)
        if stopped.is_set():
            return 0
        failures = 1 if ready_at is not None and time.monotonic() - ready_at >= 60 else failures + 1
        if failures >= 3:
            raise RuntimeError('Worker failed three times; inspect logs before retrying')
        print(f'Worker stopped; restarting on port {port} ({failures}/3)', flush=True)
        stopped.wait(2 ** failures)
    return 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=8010)
    parser.add_argument('--host', choices=['127.0.0.1', '0.0.0.0'], default='127.0.0.1')
    args = parser.parse_args()
    if os.name != 'posix':
        parser.error('Phase 1 requires Linux/Codespaces')
    if not 1 <= args.port <= 65535:
        parser.error('Invalid port')
    db = Path(os.environ.get('GROWFIT_DB_PATH', ROOT / 'backend/data/growfit.sqlite3')).expanduser().resolve()
    stopped = threading.Event()
    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, lambda *_: stopped.set())
    try:
        with reserve(args.host, args.port) as listener:
            check_database(ROOT, db)
            for name in ('index.html', 'coach.html', 'student.html', 'login.html'):
                if not (ROOT / 'source/dist' / name).is_file():
                    raise RuntimeError('Build missing; run python source/build.py first')
            return supervise(listener, ROOT, db, stopped)
    except (OSError, RuntimeError, sqlite3.Error) as exc:
        print(f'GrowFit supervisor stopped: {exc}', file=sys.stderr, flush=True)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
