from pathlib import Path
import json
import os
import tempfile
import unittest

from dev_watch import command
from dev_cleanup import cleanup, maintenance_lock


class CleanupTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        self.repo, self.state = root / 'repo', root / 'state'
        self.state.mkdir(mode=0o700)
        command(root, 'git', 'init', str(self.repo))
        command(self.repo, 'git', 'config', 'user.name', 'QA')
        command(self.repo, 'git', 'config', 'user.email', 'qa@example.invalid')
        self.releases = []
        for i in range(6):
            (self.repo / 'fixture').write_text(str(i))
            command(self.repo, 'git', 'add', 'fixture')
            command(self.repo, 'git', 'commit', '-m', str(i))
            sha = command(self.repo, 'git', 'rev-parse', 'HEAD')
            dest = self.state / (sha[:12] + '-' + f'{i:08d}')
            command(self.repo, 'git', 'worktree', 'add', '--detach', str(dest), sha)
            os.utime(dest, (1000+i,1000+i))
            self.releases.append((dest,sha))
        self.record('active.json', 'active', self.releases[0])
        self.record('status.json', 'prepared', self.releases[1])
        (self.state / 'backups').mkdir()
        (self.state / 'backups' / 'sample.sqlite3').write_text('never delete')
        (self.state / 'unrelated').mkdir()

    def record(self, file, prefix, pair):
        path, sha = pair
        (self.state / file).write_text(json.dumps({prefix+'_path': str(path),prefix+'_sha':sha}))

    def test_preview_then_apply(self):
        expected = [self.releases[2][0]]
        self.assertEqual(cleanup(self.repo,self.state),expected)
        self.assertTrue(expected[0].exists())
        self.assertEqual(cleanup(self.repo,self.state,apply=True),expected)
        self.assertFalse(expected[0].exists())
        for p,_ in self.releases[:2]+self.releases[3:]:
            self.assertTrue(p.exists())
        self.assertTrue((self.state / 'backups' / 'sample.sqlite3').exists())
        self.assertTrue((self.state / 'unrelated').exists())

    def test_refuse_when_running(self):
        with maintenance_lock(self.state):
            with self.assertRaises(RuntimeError):
                cleanup(self.repo,self.state,apply=True)
        self.assertTrue(all(p.exists() for p,_ in self.releases))

    def test_invalid_record_blocks_removal(self):
        (self.state / 'active.json').write_text('{}')
        with self.assertRaises(RuntimeError):
            cleanup(self.repo,self.state,apply=True)
        self.assertTrue(all(p.exists() for p,_ in self.releases))

    def test_keep_minimum(self):
        with self.assertRaises(ValueError):
            cleanup(self.repo,self.state,keep=2,apply=True)


if __name__ == '__main__':
    unittest.main()
