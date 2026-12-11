from __future__ import annotations

import io
import json
import os
import sqlite3
import tarfile
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from tools.backup import growfit_backup as backup


class GrowFitBackupTests(unittest.TestCase):
    def test_secret_files_are_excluded_but_example_is_kept(self):
        db = backup.ROOT / "backend" / "data" / "growfit.sqlite3"
        self.assertTrue(backup.excluded(Path(".env"), for_archive=True, db_path=db))
        self.assertTrue(backup.excluded(Path(".env.production"), for_archive=True, db_path=db))
        self.assertFalse(backup.excluded(Path(".env.example"), for_archive=True, db_path=db))
        self.assertTrue(backup.excluded(Path("credentials.json"), for_archive=True, db_path=db))
        self.assertTrue(backup.excluded(Path("certs/private.pem"), for_archive=True, db_path=db))

    def test_git_and_cache_directories_are_excluded(self):
        db = backup.ROOT / "backend" / "data" / "growfit.sqlite3"
        self.assertTrue(backup.excluded(Path(".git/config"), for_archive=True, db_path=db))
        self.assertTrue(backup.excluded(Path("backend/__pycache__/app.pyc"), for_archive=True, db_path=db))
        self.assertTrue(backup.excluded(Path("node_modules/package/index.js"), for_archive=True, db_path=db))

    def test_sqlite_snapshot_is_consistent_and_valid(self):
        with tempfile.TemporaryDirectory() as td:
            source = Path(td) / "source.sqlite3"
            snapshot = Path(td) / "snapshot.sqlite3"
            with sqlite3.connect(source) as con:
                con.execute("CREATE TABLE sample (id INTEGER PRIMARY KEY, value TEXT)")
                con.execute("INSERT INTO sample(value) VALUES ('growfit')")
                con.execute("PRAGMA user_version=12")
            digest, version = backup.make_database_snapshot(source, snapshot)
            self.assertEqual(version, 12)
            self.assertEqual(len(digest), 64)
            self.assertEqual(backup.validate_database(snapshot), 12)

    def test_writer_guard_rejects_fresh_and_other_codespaces(self):
        with tempfile.TemporaryDirectory() as td:
            marker = Path(td) / "writer.json"
            db = Path(td) / "growfit.sqlite3"
            with patch.object(backup, "writer_marker", return_value=marker), \
                 patch.object(backup, "database_path", return_value=db), \
                 patch.dict(os.environ, {"CODESPACE_NAME": "original"}):
                with self.assertRaisesRegex(backup.BackupError, "BACKUP_WRITE_BLOCKED"):
                    backup.require_writer()
                marker.write_text(json.dumps(backup.writer_identity()), encoding="utf-8")
                backup.require_writer()
                with patch.dict(os.environ, {"CODESPACE_NAME": "fresh"}):
                    with self.assertRaisesRegex(backup.BackupError, "BACKUP_WRITE_BLOCKED"):
                        backup.require_writer()
                with patch.object(backup, "database_path", return_value=Path(td) / "other.sqlite3"):
                    with self.assertRaisesRegex(backup.BackupError, "BACKUP_WRITE_BLOCKED"):
                        backup.require_writer()

    def test_unauthorized_writer_never_builds_or_publishes(self):
        with patch.object(backup, "get_key"), \
             patch.object(backup, "require_writer", side_effect=backup.BackupError("BACKUP_WRITE_BLOCKED")), \
             patch.object(backup, "build_encrypted_archive") as build, \
             patch.object(backup, "publish_encrypted_backup") as publish:
            with self.assertRaisesRegex(backup.BackupError, "BACKUP_WRITE_BLOCKED"):
                backup.do_backup("test", force=True)
            build.assert_not_called()
            publish.assert_not_called()

    def test_safe_extract_rejects_path_traversal(self):
        payload = io.BytesIO()
        with tarfile.open(fileobj=payload, mode="w:gz") as archive:
            info = tarfile.TarInfo("../escape.txt")
            data = b"unsafe"
            info.size = len(data)
            archive.addfile(info, io.BytesIO(data))
        with tempfile.TemporaryDirectory() as td:
            with self.assertRaises(backup.BackupError):
                backup.safe_extract(payload.getvalue(), Path(td))


if __name__ == "__main__":
    unittest.main()
