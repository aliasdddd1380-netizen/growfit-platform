from contextlib import closing
from pathlib import Path
import sqlite3
import tempfile
import threading
import unittest
from unittest.mock import patch

from dev_watch import ASSETS, command
from run_dev import reserve, healthy, stop_worker
from run_live import Controller, backup_database, ready_worker


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.state = Path(self.tmp.name) / 'state'
        self.state.mkdir(mode=0o700)
        self.db = Path(self.tmp.name) / 'live.sqlite3'
        with closing(sqlite3.connect(self.db)) as con:
            con.executescript('PRAGMA user_version=12; CREATE TABLE records(value TEXT); INSERT INTO records VALUES (\'keep\');')
            con.commit()
        self.sock = reserve('127.0.0.1', 0)
        self.addCleanup(self.sock.close)
        self.first, self.sha = self.release('first')
        self.ctrl = Controller(self.state, self.db, self.sock, threading.Event(), self.first)
        self.addCleanup(lambda: stop_worker(self.ctrl.worker) if self.ctrl.worker else None)

    def release(self, name, schema=12):
        root = self.state / name
        (root / 'backend').mkdir(parents=True)
        (root / 'backend/db.py').write_text(f'SCHEMA_VERSION = {schema}\n')
        (root / 'backend/app.py').write_text('from fastapi import FastAPI\napp=FastAPI()\n@app.get("/api/v1/health")\ndef health(): return {"status":"ok"}\n@app.get("/api/v1/ready")\ndef ready(): return {"status":"ready"}\n')
        (root / 'source/dist').mkdir(parents=True)
        for asset in ASSETS:
            (root / 'source/dist' / asset).write_text(name)
        command(root, 'git', 'init', '-q')
        command(root, 'git', 'add', '.')
        command(root, 'git', '-c', 'user.email=test@example.invalid', '-c', 'user.name=Test', 'commit', '-qm', name)
        return root, command(root, 'git', 'rev-parse', 'HEAD')

    def test_backup_wal(self):
        with closing(sqlite3.connect(self.db)) as con:
            con.execute('PRAGMA journal_mode=WAL')
            con.execute('INSERT INTO records VALUES ("new")')
            con.commit()
            backup = backup_database(self.db, self.state / 'backups')
            with closing(sqlite3.connect(backup)) as copy:
                self.assertEqual(copy.execute('SELECT value FROM records').fetchall(), [('keep',), ('new',)])
            self.assertEqual(backup.stat().st_mode & 0o077, 0)

    def test_switch_and_schema_block(self):
        self.assertTrue(self.ctrl.activate(self.sha, self.first))
        second, sha2 = self.release('second')
        self.assertTrue(self.ctrl.activate(sha2, second))
        pid = self.ctrl.worker.pid
        third, sha3 = self.release('third', schema=13)
        self.assertFalse(self.ctrl.activate(sha3, third))
        self.assertEqual(self.ctrl.worker.pid, pid)
        self.assertEqual(self.ctrl.status['active_sha'], sha2)
        self.assertTrue(healthy(self.sock.getsockname()[1]))
        self.assertFalse(self.ctrl.activate(sha3, third))

    def test_failed_activation_rolls_back_code_only(self):
        self.assertTrue(self.ctrl.activate(self.sha, self.first))
        second, sha2 = self.release('second')
        def fail_real(root, db, listener, stopped):
            if root == second and db == self.db:
                with closing(sqlite3.connect(db)) as con:
                    con.execute('INSERT INTO records VALUES ("after-backup")')
                    con.commit()
                raise RuntimeError('simulated activation failure')
            return ready_worker(root, db, listener, stopped)
        with patch('run_live.ready_worker', side_effect=fail_real):
            self.assertFalse(self.ctrl.activate(sha2, second))
        self.assertEqual(self.ctrl.status['active_sha'], self.sha)
        self.assertTrue(healthy(self.sock.getsockname()[1]))
        with closing(sqlite3.connect(self.db)) as con:
            self.assertEqual(con.execute('SELECT value FROM records').fetchall(), [('keep',), ('after-backup',)])

    def test_preflight_failure_keeps_old_pid(self):
        self.assertTrue(self.ctrl.activate(self.sha, self.first))
        pid = self.ctrl.worker.pid
        second, sha2 = self.release('second')
        with patch('run_live.ready_worker', side_effect=RuntimeError('probe failure')):
            self.assertFalse(self.ctrl.activate(sha2, second))
        self.assertEqual(self.ctrl.worker.pid, pid)
        self.assertEqual(self.ctrl.status['active_sha'], self.sha)


if __name__ == '__main__':
    unittest.main()
