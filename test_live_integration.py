import json
from contextlib import closing
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
import unittest

from dev_watch import ASSETS, command
from run_dev import reserve, healthy


class LiveIntegration(unittest.TestCase):
    def test_single_command_update_and_failed_build(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            root, state = base / 'repo', base / 'state'
            root.mkdir()
            command(base, 'git', 'init', '--bare', str(base / 'remote'))
            command(root, 'git', 'init', '-b', 'staging')
            command(root, 'git', 'remote', 'add', 'origin', str(base / 'remote'))
            command(root, 'git', 'config', 'user.name', 'Test')
            command(root, 'git', 'config', 'user.email', 'test@example.invalid')
            (root / 'backend/tests').mkdir(parents=True)
            (root / 'source').mkdir()
            for name in ('run_live.py', 'dev_watch.py', 'run_dev.py'):
                shutil.copy2(Path(__file__).parent / name, root / name)
            for name in ('requirements.txt', 'requirements-dev.txt'):
                (root / 'backend' / name).write_text('')
            (root / 'backend/db.py').write_text('SCHEMA_VERSION = 12\n')
            (root / 'backend/app.py').write_text('from fastapi import FastAPI\napp=FastAPI()\n@app.get("/api/v1/health")\ndef health(): return {"status":"ok"}\n@app.get("/api/v1/ready")\ndef ready(): return {"status":"ready"}\n')
            (root / 'backend/tests/test_foundation.py').write_text('def test_ok():\n    assert True\n')
            build = root / 'source/build.py'
            good = 'from pathlib import Path\np=Path("source/dist")\np.mkdir()\n' + '\n'.join(f'(p/{name!r}).write_text("ok")' for name in ASSETS)
            def publish(code):
                build.write_text(code)
                command(root, 'git', 'add', '.')
                command(root, 'git', 'commit', '-m', 'fixture')
                command(root, 'git', 'push', 'origin', 'staging')
                return command(root, 'git', 'rev-parse', 'HEAD')
            sha1 = publish(good)
            db = base / 'db.sqlite3'
            with closing(sqlite3.connect(db)) as con:
                con.executescript('PRAGMA user_version=12; CREATE TABLE records(value TEXT); INSERT INTO records VALUES ("keep");')
            with reserve('127.0.0.1', 0) as sock:
                port = sock.getsockname()[1]
            argv = [sys.executable, str(root / 'run_live.py'), '--state-dir', str(state), '--db', str(db), '--branch', 'staging', '--interval', '5', '--port', str(port)]
            def wait_for(path, key, val):
                deadline = time.monotonic() + 30
                while time.monotonic() < deadline:
                    if process.poll() is not None:
                        self.fail('Engine exited early')
                    if path.exists() and json.loads(path.read_text()).get(key) == val:
                        return
                    time.sleep(.2)
                self.fail(f'{key} did not reach {val}')
            with (base / 'engine.log').open('w+') as log:
                process = subprocess.Popen(argv, stdout=log, stderr=log)
                try:
                    wait_for(state / 'active.json', 'active_sha', sha1)
                    self.assertTrue(healthy(port))
                    duplicate = subprocess.run(argv, capture_output=True, timeout=5)
                    self.assertNotEqual(duplicate.returncode, 0)
                    self.assertTrue(healthy(port))
                    sha2 = publish(good + '\n# updated\n')
                    wait_for(state / 'active.json', 'active_sha', sha2)
                    self.assertTrue(healthy(port))
                    publish('raise SystemExit(1)\n')
                    wait_for(state / 'status.json', 'state', 'FAILED_CANDIDATE')
                    self.assertEqual(json.loads((state / 'active.json').read_text())['active_sha'], sha2)
                    self.assertTrue(healthy(port))
                    with closing(sqlite3.connect(db)) as con:
                        self.assertEqual(con.execute('SELECT value FROM records').fetchall(), [('keep',)])
                finally:
                    process.terminate()
                    try:
                        process.wait(timeout=15)
                    except subprocess.TimeoutExpired:
                        process.kill()
                        process.wait()
            self.assertEqual(process.returncode, 0)
            with reserve('127.0.0.1', port):
                pass


if __name__ == '__main__':
    unittest.main()
