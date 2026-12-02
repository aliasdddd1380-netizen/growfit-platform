"""Phase 2: prepare tested GrowFit releases; never activate them."""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parent
BRANCH = 'qa/integrated-phase7.1-staging'
ASSETS = ('index.html', 'login.html', 'coach.html', 'student.html',
          'gf-exercise-workspace.js', 'gf-body-heat-map.js',
          'growfit-exercise-timer-v9.js', 'sw.js')


def command(root, *args, env=None, timeout=600):
    return subprocess.run(args, cwd=root, env=env, timeout=timeout,
                          check=True, stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT, text=True).stdout.strip()


def save(path, data):
    temp = path.with_suffix('.tmp')
    temp.write_text(json.dumps(data, indent=2), encoding='utf-8')
    os.replace(temp, path)


class Watcher:
    def __init__(self, root, state, branch=BRANCH):
        self.root, self.state = root.resolve(), state.resolve()
        self.branch = branch
        if self.state.is_relative_to(self.root):
            raise ValueError('State directory must be outside source checkout')
        command(self.root, 'git', 'check-ref-format', 'refs/heads/' + branch)
        self.state.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.status_path = self.state / 'status.json'
        self.ref = 'refs/growfit/candidate/' + hashlib.sha256(str(self.state).encode()).hexdigest()[:20]

    def fetch(self):
        command(self.root, 'git', 'fetch', '--no-tags', 'origin',
                '+refs/heads/' + self.branch + ':' + self.ref, timeout=60)
        return command(self.root, 'git', 'rev-parse', self.ref + '^{commit}')

    def validate(self, candidate):
        with tempfile.TemporaryDirectory(prefix='qa-', dir=self.state) as tmp:
            env = dict(os.environ, GROWFIT_DB_PATH=str(Path(tmp) / 'qa.sqlite3'),
                       PYTHONDONTWRITEBYTECODE='1')
            env.pop('PYTHONPATH', None)
            dist = candidate / 'source/dist'
            if dist.exists():
                shutil.rmtree(dist)
            command(candidate, sys.executable, 'source/build.py', env=env)
            for name in ASSETS:
                path = dist / name
                if not path.is_file() or not path.stat().st_size:
                    raise RuntimeError('Missing build asset: ' + name)
            command(candidate, sys.executable, '-m', 'compileall', '-q', 'backend', env=env)
            command(candidate, sys.executable, '-m', 'pytest', '-q', 'backend/tests', env=env)
            # An actual GrowFit checkout must not silently skip removed QA gates.
            real_checkout = (self.root / 'source/src/base-coach.html').is_file()
            scripts = {'tests/exercise-energy-engine.js', 'tests/domain-smoke.js',
                       'tests/integrated-qa-72.js', 'tests/timer-bridge-runtime.js',
                       'tools/test_exercise_workspace_group_draft.js'}
            if real_checkout:
                scripts.update(str(p.relative_to(self.root)) for p in (self.root / 'tools').glob('test_*.js'))
            for script in sorted(scripts):
                if (candidate / script).is_file():
                    command(candidate, 'node', script, env=env)
                elif real_checkout:
                    raise RuntimeError('Missing required QA gate: ' + script)

    def tick(self, retry=False):
        data = json.loads(self.status_path.read_text()) if self.status_path.exists() else {}
        try:
            sha = self.fetch()
        except (OSError, subprocess.SubprocessError):
            data.update(state='FETCH_FAILED', error='Git fetch failed', checked_at=time.time())
            save(self.status_path, data)
            return data
        if data.get('attempted_sha') == sha and not retry and data.get('result') in ('prepared', 'failed'):
            data.update(state='PREPARED' if data['result'] == 'prepared' else 'FAILED_CANDIDATE',
                        checked_at=time.time(), error=data.get('candidate_error'))
            save(self.status_path, data)
            return data
        candidate = Path(tempfile.mkdtemp(prefix=sha[:12] + '-', dir=self.state))
        data.update(state='BUILDING', attempted_sha=sha, result='building', error=None,
                    checked_at=time.time())
        save(self.status_path, data)
        stage = 'worktree'
        added = False
        try:
            command(self.root, 'git', 'worktree', 'add', '--detach', str(candidate), sha)
            added = True
            stage = 'dependency check'
            # Do not silently change the installed Python environment.
            for name in ('requirements.txt', 'requirements-dev.txt'):
                if (candidate / 'backend' / name).read_bytes() != (self.root / 'backend' / name).read_bytes():
                    raise RuntimeError('Dependency manifest changed; review environment first')
            stage = 'build and tests'
            self.validate(candidate)
            data.update(state='PREPARED', result='prepared', prepared_sha=sha,
                        prepared_path=str(candidate), candidate_error=None)
        except (OSError, RuntimeError, subprocess.SubprocessError):
            data.update(state='FAILED_CANDIDATE', result='failed',
                        error=stage + ' failed', candidate_error=stage + ' failed')
            try:
                if added:
                    command(self.root, 'git', 'worktree', 'remove', '--force', str(candidate))
                else:
                    candidate.rmdir()
            except (OSError, subprocess.SubprocessError):
                data['cleanup_required'] = str(candidate)
        save(self.status_path, data)
        return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    key = hashlib.sha256(str(ROOT).encode()).hexdigest()[:12]
    parser.add_argument('--state-dir', type=Path, default=Path(os.environ.get('GF_DEV_STATE_DIR', str(Path.home() / '.growfit-dev' / key))))
    parser.add_argument('--branch', default=os.environ.get('GF_DEV_BRANCH', BRANCH))
    parser.add_argument('--interval', type=int, default=int(os.environ.get('GF_DEV_POLL_SECONDS', '20')))
    parser.add_argument('--once', action='store_true')
    parser.add_argument('--retry', action='store_true', help='Retry the first observed SHA once')
    args = parser.parse_args()
    if args.interval < 5:
        parser.error('Interval must be at least 5 seconds')
    watcher = Watcher(ROOT, args.state_dir, args.branch)
    with (watcher.state / 'watch.lock').open('a') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            parser.exit(1, 'Another watcher is running\n')
        retry = args.retry
        while True:
            result = watcher.tick(retry=retry)
            retry = False
            print(result['state'], result.get('attempted_sha', ''), flush=True)
            if args.once:
                return 0 if result['state'] == 'PREPARED' else 1
            time.sleep(args.interval)


if __name__ == '__main__':
    raise SystemExit(main())
