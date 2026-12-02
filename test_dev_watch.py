import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from dev_watch import Watcher, command, ASSETS


class WatchTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        base = Path(self.tmp.name)
        self.root = base / 'checkout'
        self.root.mkdir()
        remote = base / 'remote.git'
        command(base, 'git', 'init', '--bare', str(remote))
        command(self.root, 'git', 'init', '-b', 'staging')
        command(self.root, 'git', 'config', 'user.email', 'test@example.invalid')
        command(self.root, 'git', 'config', 'user.name', 'Test')
        command(self.root, 'git', 'remote', 'add', 'origin', str(remote))
        (self.root / 'backend/tests').mkdir(parents=True)
        (self.root / 'source').mkdir()
        for name in ('requirements.txt', 'requirements-dev.txt'):
            (self.root / 'backend' / name).write_text('')
        (self.root / 'backend/tests/test_foundation.py').write_text('def test_ok():\n    assert True\n')
        self.build = self.root / 'source/build.py'
        self.build.write_text('from pathlib import Path\np=Path("source/dist")\np.mkdir()\n' + '\n'.join(f'(p/{name!r}).write_text("ok")' for name in ASSETS))
        self.publish()
        self.watcher = Watcher(self.root, base / 'state', 'staging')

    def publish(self):
        command(self.root, 'git', 'add', '.')
        command(self.root, 'git', 'commit', '-m', 'fixture')
        command(self.root, 'git', 'push', 'origin', 'staging')

    def test_prepare_skip_and_failed_build(self):
        first = self.watcher.tick()
        self.assertEqual(first['state'], 'PREPARED')
        good = Path(first['prepared_path'])
        self.assertTrue((good / 'source/dist/coach.html').exists())
        self.assertFalse((self.root / 'source/dist').exists())
        with patch.object(self.watcher, 'validate', side_effect=AssertionError('duplicate build')):
            self.assertEqual(self.watcher.tick()['prepared_sha'], first['prepared_sha'])
        self.build.write_text('raise SystemExit(1)\n')
        self.publish()
        (self.root / 'uncommitted.txt').write_text('keep me')
        failed = self.watcher.tick()
        self.assertEqual(failed['state'], 'FAILED_CANDIDATE')
        self.assertEqual(failed['prepared_path'], str(good))
        self.assertTrue(good.exists())
        self.assertEqual((self.root / 'uncommitted.txt').read_text(), 'keep me')
        with patch.object(self.watcher, 'validate', side_effect=AssertionError('duplicate build')):
            self.assertEqual(self.watcher.tick()['state'], 'FAILED_CANDIDATE')
        self.assertEqual(self.watcher.tick(retry=True)['state'], 'FAILED_CANDIDATE')

    def test_fetch_error_keeps_prepared(self):
        good = self.watcher.tick()
        command(self.root, 'git', 'remote', 'set-url', 'origin', str(self.root / 'missing'))
        result = self.watcher.tick()
        self.assertEqual(result['state'], 'FETCH_FAILED')
        self.assertEqual(result['prepared_sha'], good['prepared_sha'])

    def test_test_failure_keeps_prepared(self):
        good = self.watcher.tick()
        (self.root / 'backend/tests/test_foundation.py').write_text('def test_bad():\n    assert False\n')
        self.publish()
        failed = self.watcher.tick()
        self.assertEqual(failed['state'], 'FAILED_CANDIDATE')
        self.assertEqual(failed['prepared_path'], good['prepared_path'])

    def test_refuses_state_inside_checkout(self):
        with self.assertRaises(ValueError):
            Watcher(self.root, self.root / 'state', 'staging')


if __name__ == '__main__':
    unittest.main()
