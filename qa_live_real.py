"""Real-repository acceptance test; runs only against a temporary clone and DB."""
from contextlib import closing
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import time
from urllib.request import build_opener, ProxyHandler

from dev_watch import ASSETS, command
from run_dev import reserve, healthy

ROOT = Path(__file__).resolve().parent
HTTP = build_opener(ProxyHandler({}))


def main():
    with tempfile.TemporaryDirectory(prefix='growfit-real-qa-') as temp:
        base = Path(temp)
        remote, checkout, state = base / 'remote.git', base / 'checkout', base / 'state'
        command(ROOT, 'git', 'clone', '--bare', '--no-local', str(ROOT), str(remote))
        head = command(ROOT, 'git', 'rev-parse', 'HEAD')
        command(base, 'git', '--git-dir', str(remote), 'update-ref', 'refs/heads/qa-smoke', head)
        command(base, 'git', 'clone', '--branch', 'qa-smoke', str(remote), str(checkout))
        command(checkout, 'git', 'config', 'user.name', 'GrowFit QA')
        command(checkout, 'git', 'config', 'user.email', 'qa@example.invalid')
        db = base / 'qa.sqlite3'
        env = dict(os.environ, GROWFIT_DB_PATH=str(db))
        command(checkout / 'backend', sys.executable, '-c',
                'from db import migrate; import os; migrate(os.environ["GROWFIT_DB_PATH"])', env=env)
        with closing(sqlite3.connect(db)) as con:
            con.execute("INSERT INTO accounts(id,email,password_hash,role) VALUES(?,?,?,?)",
                        ('qa-coach', 'qa-coach@example.invalid', 'test-only', 'coach'))
            con.commit()
        with reserve('127.0.0.1', 0) as sock:
            port = sock.getsockname()[1]
        argv = [sys.executable, str(checkout / 'run_live.py'), '--state-dir', str(state),
                '--db', str(db), '--port', str(port), '--branch', 'qa-smoke', '--interval', '5']
        log = base / 'live.log'

        def wait_status(file, key, value):
            end = time.monotonic() + 180
            while time.monotonic() < end:
                if proc.poll() is not None:
                    raise RuntimeError('Live engine exited: ' + str(proc.returncode))
                if file.exists() and json.loads(file.read_text()).get(key) == value:
                    return
                time.sleep(.5)
            raise RuntimeError(f'Timed out waiting for {key}={value}')

        def get(path):
            with HTTP.open(f'http://127.0.0.1:{port}/{path}', timeout=10) as response:
                assert response.status == 200, path
                return response.read()

        def check_pages():
            assert healthy(port), 'health/ready failed'
            for name in ('index.html', 'login.html', *[a for a in ASSETS if a.endswith('.js')]):
                assert get(name), f'Empty {name}'

        def publish():
            command(checkout, 'git', 'add', 'source')
            command(checkout, 'git', 'commit', '-m', 'QA-only change')
            command(checkout, 'git', 'push', 'origin', 'qa-smoke')
            return command(checkout, 'git', 'rev-parse', 'HEAD')

        with log.open('w') as output:
            proc = subprocess.Popen(argv, cwd=checkout, env=env, stdout=output, stderr=output)
            try:
                wait_status(state / 'active.json', 'active_sha', head)
                check_pages()
                print('PASS: actual application initial activation and assets', flush=True)
                template = checkout / 'source/src/start.template.html'
                with template.open('a', encoding='utf-8') as out:
                    out.write('\n<!-- growfit-qa-live-refresh -->\n')
                second = publish()
                wait_status(state / 'active.json', 'active_sha', second)
                check_pages()
                assert b'growfit-qa-live-refresh' in get('index.html')
                print('PASS: actual HTML update via same browser origin', flush=True)
                (checkout / 'source/build.py').write_text('raise SystemExit(9)\n', encoding='utf-8')
                bad = publish()
                wait_status(state / 'status.json', 'attempted_sha', bad)
                wait_status(state / 'status.json', 'state', 'FAILED_CANDIDATE')
                assert json.loads((state / 'active.json').read_text())['active_sha'] == second
                check_pages()
                assert b'growfit-qa-live-refresh' in get('index.html')
                with closing(sqlite3.connect(db)) as con:
                    assert con.execute("SELECT id FROM accounts WHERE id='qa-coach'").fetchone() == ('qa-coach',)
                print('PASS: rejected broken build and preserved account', flush=True)
            except Exception:
                output.flush()
                print(log.read_text(errors='replace')[-5000:], file=sys.stderr)
                for name in ('status.json', 'active.json'):
                    path = state / name
                    if path.exists():
                        print(path.read_text(), file=sys.stderr)
                raise
            finally:
                proc.terminate()
                try:
                    proc.wait(timeout=20)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait()
        assert proc.returncode == 0, proc.returncode
        with reserve('127.0.0.1', port):
            pass


if __name__ == '__main__':
    main()
