import os
from contextlib import closing
from pathlib import Path
import signal
import sqlite3
import subprocess
import sys
import tempfile
import time
import unittest

import run_dev


@unittest.skipUnless(os.name == 'posix', 'POSIX supervisor')
class SupervisorTests(unittest.TestCase):
    def test_port_collision(self):
        with run_dev.reserve('127.0.0.1', 0) as listener:
            port = listener.getsockname()[1]
            with self.assertRaises(OSError):
                run_dev.reserve('127.0.0.1', port)

    def test_schema_guard(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            (root / 'backend').mkdir()
            (root / 'backend/db.py').write_text('SCHEMA_VERSION = 12\n')
            db = root / 'test.sqlite3'
            with self.assertRaises(RuntimeError):
                run_dev.check_database(root, db)
            with closing(sqlite3.connect(db)) as con:
                con.execute('PRAGMA user_version = 11')
            with self.assertRaises(RuntimeError):
                run_dev.check_database(root, db)
            with closing(sqlite3.connect(db)) as con:
                self.assertEqual(con.execute('PRAGMA user_version').fetchone()[0], 11)
                con.execute('PRAGMA user_version = 12')
            run_dev.check_database(root, db)

    def test_worker_restart_same_port(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            backend = root / 'backend'
            backend.mkdir()
            (backend / 'db.py').write_text('SCHEMA_VERSION = 12\n')
            db = root / 'test.sqlite3'
            with closing(sqlite3.connect(db)) as con:
                con.execute('PRAGMA user_version = 12')
            (backend / 'app.py').write_text('''import os
from fastapi import FastAPI
app = FastAPI()
@app.get('/api/v1/health')
def health(): return {'status':'ok', 'pid':os.getpid()}
@app.get('/api/v1/ready')
def ready(): return {'status':'ready'}
''')
            for name in ('index.html', 'coach.html', 'student.html', 'login.html'):
                dest = root / 'source/dist' / name
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.touch()
            script = root / 'run_dev.py'
            script.write_bytes(Path(run_dev.__file__).read_bytes())
            with run_dev.reserve('127.0.0.1', 0) as sock:
                port = sock.getsockname()[1]
            process = subprocess.Popen([sys.executable, str(script), '--port', str(port)],
                                       env=dict(os.environ, GROWFIT_DB_PATH=str(db)),
                                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            def wait_pid(old=None):
                import json
                end = time.monotonic() + 15
                while time.monotonic() < end:
                    try:
                        with run_dev.HTTP.open(f'http://127.0.0.1:{port}/api/v1/health', timeout=.5) as r:
                            pid = json.load(r)['pid']
                        if pid != old and run_dev.healthy(port):
                            return pid
                    except OSError:
                        pass
                    time.sleep(.2)
                self.fail('Worker did not become ready')
            try:
                pid = wait_pid()
                time.sleep(2)
                os.kill(pid, signal.SIGKILL)
                self.assertNotEqual(wait_pid(pid), pid)
                with self.assertRaises(OSError):
                    run_dev.reserve('127.0.0.1', port)
            finally:
                process.terminate()
                try:
                    process.wait(timeout=15)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()
            self.assertEqual(process.returncode, 0)
            with run_dev.reserve('127.0.0.1', port):
                pass


if __name__ == '__main__':
    unittest.main()
