from __future__ import annotations

import io
import json
import os
import sqlite3
import subprocess
import signal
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

    def _tar_payload(self, entries):
        payload = io.BytesIO()
        with tarfile.open(fileobj=payload, mode="w:gz") as archive:
            for info, data in entries:
                if data is not None:
                    info.size = len(data)
                    archive.addfile(info, io.BytesIO(data))
                else:
                    archive.addfile(info)
        return payload.getvalue()

    def test_safe_extract_rejects_path_traversal(self):
        info = tarfile.TarInfo("../escape.txt")
        with tempfile.TemporaryDirectory() as td:
            with self.assertRaises(backup.BackupError):
                backup.safe_extract(self._tar_payload([(info, b"unsafe")]), Path(td))

    def test_safe_extract_rejects_links_and_duplicate_paths(self):
        link = tarfile.TarInfo("linked.txt")
        link.type = tarfile.SYMTYPE
        link.linkname = "/tmp/outside"
        with tempfile.TemporaryDirectory() as td:
            with self.assertRaises(backup.BackupError):
                backup.safe_extract(self._tar_payload([(link, None)]), Path(td))

        first = tarfile.TarInfo("same.txt")
        second = tarfile.TarInfo("same.txt")
        with tempfile.TemporaryDirectory() as td:
            with self.assertRaises(backup.BackupError):
                backup.safe_extract(
                    self._tar_payload([(first, b"one"), (second, b"two")]),
                    Path(td),
                )

    def test_safe_extract_rejects_oversized_member_before_writing(self):
        with patch.object(backup, "MAX_ARCHIVE_MEMBER_BYTES", 8):
            info = tarfile.TarInfo("oversized.bin")
            payload = self._tar_payload([(info, b"x" * 9)])
            with tempfile.TemporaryDirectory() as td:
                with self.assertRaisesRegex(backup.BackupError, "permitted size"):
                    backup.safe_extract(payload, Path(td))
                self.assertEqual(list(Path(td).iterdir()), [])

    def test_safe_extract_rejects_archive_exceeding_total_size(self):
        entries = []
        for name in ("first.bin", "second.bin"):
            info = tarfile.TarInfo(name)
            entries.append((info, b"x" * 6))
        with (
            patch.object(backup, "MAX_ARCHIVE_MEMBER_BYTES", 8),
            patch.object(backup, "MAX_ARCHIVE_TOTAL_BYTES", 10),
        ):
            with tempfile.TemporaryDirectory() as td:
                with self.assertRaisesRegex(backup.BackupError, "total extracted size"):
                    backup.safe_extract(self._tar_payload(entries), Path(td))
                self.assertEqual(list(Path(td).iterdir()), [])

    def test_safe_extract_requires_empty_destination(self):
        with tempfile.TemporaryDirectory() as td:
            destination = Path(td)
            (destination / "pre-existing.txt").write_text("keep")
            info = tarfile.TarInfo("new.txt")
            with self.assertRaisesRegex(backup.BackupError, "must be empty"):
                backup.safe_extract(self._tar_payload([(info, b"new")]), destination)
            self.assertEqual((destination / "pre-existing.txt").read_text(), "keep")


    def _create_test_database(self, path: Path) -> str:
        path.parent.mkdir(parents=True, exist_ok=True)
        with sqlite3.connect(path) as con:
            con.execute("CREATE TABLE sample (id INTEGER PRIMARY KEY, value TEXT)")
            con.execute("INSERT INTO sample(value) VALUES ('trusted-growfit')")
            con.execute("CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, account_id TEXT, expires_at INTEGER)")
            con.execute("CREATE TABLE admin_sessions (token_hash TEXT PRIMARY KEY, admin_id TEXT, expires_at INTEGER)")
            con.execute("CREATE TABLE password_resets (token_hash TEXT PRIMARY KEY, account_id TEXT, expires_at INTEGER)")
            con.execute("INSERT INTO sessions VALUES ('user-session-hash', 'user-1', 9999999999)")
            con.execute("INSERT INTO admin_sessions VALUES ('admin-session-hash', 'admin-1', 9999999999)")
            con.execute("INSERT INTO password_resets VALUES ('reset-token-hash', 'user-1', 9999999999)")
            con.execute("PRAGMA user_version=12")
        with tempfile.TemporaryDirectory() as td:
            snapshot = Path(td) / "snapshot.sqlite3"
            digest, _ = backup.make_database_snapshot(path, snapshot)
        return digest

    def test_verify_archive_enforces_member_and_total_limits_before_database_read(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            db = root / "growfit.sqlite3"
            self._create_test_database(db)
            db_bytes = db.read_bytes()

            database = tarfile.TarInfo("backend/data/growfit.sqlite3")
            oversized = tarfile.TarInfo("large.bin")
            payload = self._tar_payload([
                (database, db_bytes),
                (oversized, b"x" * (2 * 1024 * 1024 + 1)),
            ])
            with patch.object(backup, "MAX_ARCHIVE_MEMBER_BYTES", 3 * 1024 * 1024):
                with self.assertRaisesRegex(backup.BackupError, "total extracted size"):
                    with patch.object(backup, "MAX_ARCHIVE_TOTAL_BYTES", len(db_bytes) + 100):
                        backup.verify_archive(payload)

            with patch.object(backup, "MAX_ARCHIVE_MEMBERS", 1):
                with self.assertRaisesRegex(backup.BackupError, "too many members"):
                    backup.verify_archive(payload)

    def test_verify_archive_rejects_unsafe_members_before_database_read(self):
        with tempfile.TemporaryDirectory() as td:
            db = Path(td) / "growfit.sqlite3"
            self._create_test_database(db)
            database = tarfile.TarInfo("backend/data/growfit.sqlite3")
            traversal = tarfile.TarInfo("../escape.txt")
            payload = self._tar_payload([
                (database, db.read_bytes()),
                (traversal, b"unsafe"),
            ])
            with self.assertRaisesRegex(backup.BackupError, "unsafe path"):
                backup.verify_archive(payload)

    def test_archive_validator_accepts_normal_tar_directory_names(self):
        directory = tarfile.TarInfo("backend/data/")
        directory.type = tarfile.DIRTYPE
        file_info = tarfile.TarInfo("backend/data/example.txt")
        payload = self._tar_payload([
            (directory, None),
            (file_info, b"growfit"),
        ])
        with tarfile.open(fileobj=io.BytesIO(payload), mode="r:gz") as archive:
            self.assertEqual(len(backup.validated_archive_members(archive)), 2)

    def _auth_counts(self, path: Path) -> dict[str, int]:
        with sqlite3.connect(path) as con:
            return {
                table: con.execute("SELECT COUNT(*) FROM " + table).fetchone()[0]
                for table in ("sessions", "admin_sessions", "password_resets")
            }

    def test_revoke_restored_credentials_clears_all_restored_auth_tokens(self):
        with tempfile.TemporaryDirectory() as td:
            db_path = Path(td) / "growfit.sqlite3"
            self._create_test_database(db_path)

            revoked = backup.revoke_restored_credentials(db_path)

            self.assertEqual(revoked, {
                "sessions": 1,
                "admin_sessions": 1,
                "password_resets": 1,
            })
            self.assertEqual(self._auth_counts(db_path), {
                "sessions": 0,
                "admin_sessions": 0,
                "password_resets": 0,
            })
            self.assertEqual(backup.validate_database(db_path), 12)

    def test_manual_restore_revokes_restored_sessions_and_password_reset_tokens(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            source = root / "source.sqlite3"
            self._create_test_database(source)
            destination = root / "restored"

            def extract(_archive, target):
                restored = target / "backend" / "data" / "growfit.sqlite3"
                restored.parent.mkdir(parents=True, exist_ok=True)
                restored.write_bytes(source.read_bytes())

            with (
                patch.object(backup, "fetch_latest", return_value=(
                    {"database_sha256": "verified"},
                    {"created_at": "2026-12-11T00:00:00Z", "source_branch": "main", "source_commit": "abc123"},
                    b"encrypted",
                )),
                patch.object(backup, "decrypt_archive", return_value=b"archive"),
                patch.object(backup, "verify_archive", return_value={
                    "archive_members": 1,
                    "database_integrity": "ok",
                    "database_schema_version": 12,
                }),
                patch.object(backup, "safe_extract", side_effect=extract),
            ):
                backup.restore_backup(destination)

            restored_db = destination / "backend" / "data" / "growfit.sqlite3"
            self.assertEqual(self._auth_counts(restored_db), {
                "sessions": 0,
                "admin_sessions": 0,
                "password_resets": 0,
            })
            self.assertEqual(backup.validate_database(restored_db), 12)

    def test_bootstrap_restores_missing_database_and_authorizes_only_verified_snapshot(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            target = root / "project" / "backend" / "data" / "growfit.sqlite3"
            source = root / "source.sqlite3"
            expected_hash = self._create_test_database(source)
            identity = {
                "codespace": "fresh-codespace",
                "database": str(target),
                "repository": backup.REPOSITORY,
                "branch": backup.BACKUP_BRANCH,
            }

            def extract(_archive, destination):
                restored = destination / "backend" / "data" / "growfit.sqlite3"
                restored.parent.mkdir(parents=True, exist_ok=True)
                backup.make_database_snapshot(source, restored)

            with patch.object(backup, "writer_identity", return_value=identity), \
                 patch.object(backup, "require_writer", return_value=None), \
                 patch.object(backup, "database_path", return_value=target), \
                 patch.object(backup, "fetch_latest", return_value=(
                     {"database_sha256": expected_hash},
                     {"created_at": "2026-12-11T00:00:00Z", "source_branch": "main", "source_commit": "abc123"},
                     b"encrypted",
                 )), \
                 patch.object(backup, "decrypt_archive", return_value=b"archive"), \
                 patch.object(backup, "verify_archive", return_value={"database_sha256": expected_hash}), \
                 patch.object(backup, "safe_extract", side_effect=extract), \
                 patch.object(backup, "authorize_writer") as authorize:
                backup.bootstrap_writer_from_backup()

            self.assertTrue(target.is_file())
            self.assertEqual(backup.validate_database(target), 12)
            self.assertEqual(self._auth_counts(target), {
                "sessions": 0,
                "admin_sessions": 0,
                "password_resets": 0,
            })
            authorize.assert_called_once_with("fresh-codespace")

    def test_bootstrap_never_overwrites_an_existing_database_that_differs(self):
        with tempfile.TemporaryDirectory() as td:
            target = Path(td) / "growfit.sqlite3"
            local_hash = self._create_test_database(target)
            original_file_hash = backup.sha256_file(target)
            identity = {
                "codespace": "fresh-codespace",
                "database": str(target),
                "repository": backup.REPOSITORY,
                "branch": backup.BACKUP_BRANCH,
            }
            with patch.object(backup, "writer_identity", return_value=identity), \
                 patch.object(backup, "require_writer", side_effect=backup.BackupError("BACKUP_WRITE_BLOCKED")), \
                 patch.object(backup, "PRIMARY_CODESPACE", "fresh-codespace"), \
                 patch.object(backup, "database_path", return_value=target), \
                 patch.object(backup, "fetch_latest", return_value=(
                     {"database_sha256": "0" * 64}, {"created_at": "test"}, b"encrypted"
                 )), \
                 patch.object(backup, "decrypt_archive", return_value=b"archive"), \
                 patch.object(backup, "verify_archive", return_value={"database_sha256": "0" * 64}), \
                 patch.object(backup, "authorize_writer") as authorize:
                with self.assertRaisesRegex(backup.BackupError, "Existing database differs"):
                    backup.bootstrap_writer_from_backup()
            self.assertEqual(backup.sha256_file(target), original_file_hash)
            self.assertNotEqual(local_hash, "0" * 64)
            authorize.assert_not_called()

    def test_bootstrap_authorizes_existing_database_only_when_hash_matches(self):
        with tempfile.TemporaryDirectory() as td:
            target = Path(td) / "growfit.sqlite3"
            expected_hash = self._create_test_database(target)
            identity = {
                "codespace": "fresh-codespace",
                "database": str(target),
                "repository": backup.REPOSITORY,
                "branch": backup.BACKUP_BRANCH,
            }
            with patch.object(backup, "writer_identity", return_value=identity), \
                 patch.object(backup, "require_writer", side_effect=backup.BackupError("BACKUP_WRITE_BLOCKED")), \
                 patch.object(backup, "PRIMARY_CODESPACE", "fresh-codespace"), \
                 patch.object(backup, "database_path", return_value=target), \
                 patch.object(backup, "fetch_latest", return_value=(
                     {"database_sha256": expected_hash}, {"created_at": "test"}, b"encrypted"
                 )), \
                 patch.object(backup, "decrypt_archive", return_value=b"archive"), \
                 patch.object(backup, "verify_archive", return_value={"database_sha256": expected_hash}), \
                 patch.object(backup, "safe_extract") as extract, \
                 patch.object(backup, "authorize_writer") as authorize:
                backup.bootstrap_writer_from_backup()
            extract.assert_not_called()
            self.assertEqual(self._auth_counts(target), {
                "sessions": 0,
                "admin_sessions": 0,
                "password_resets": 0,
            })
            authorize.assert_called_once_with("fresh-codespace")


    def test_bootstrap_preserves_sessions_for_already_authorized_writer(self):
        with tempfile.TemporaryDirectory() as td:
            target = Path(td) / "growfit.sqlite3"
            self._create_test_database(target)
            identity = {
                "codespace": "authorized-codespace",
                "database": str(target),
                "repository": backup.REPOSITORY,
                "branch": backup.BACKUP_BRANCH,
            }
            with (
                patch.object(backup, "writer_identity", return_value=identity),
                patch.object(backup, "require_writer", return_value=None),
                patch.object(backup, "database_path", return_value=target),
                patch.object(backup, "fetch_latest") as fetch,
            ):
                backup.bootstrap_writer_from_backup()

            self.assertEqual(self._auth_counts(target), {
                "sessions": 1,
                "admin_sessions": 1,
                "password_resets": 1,
            })
            fetch.assert_not_called()

    def test_bootstrap_cannot_grant_writer_to_another_codespace(self):
        with patch.object(backup, "writer_identity", return_value={"codespace": "other"}), \
             patch.object(backup, "PRIMARY_CODESPACE", "original"), \
             patch.object(backup, "require_writer", side_effect=backup.BackupError("BACKUP_WRITE_BLOCKED")), \
             patch.object(backup, "fetch_latest") as fetch, \
             patch.object(backup, "authorize_writer") as authorize:
            with self.assertRaisesRegex(backup.BackupError, "explicit handover"):
                backup.bootstrap_writer_from_backup()
            fetch.assert_not_called()
            authorize.assert_not_called()

    def test_startup_scripts_do_not_pass_locks_to_background_children(self):
        # Isolate the real shell scripts in a scratch git repo; replace only
        # runtime paths and mock Python/network commands with harmless stubs.
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            subprocess.run(["git", "init", "-q", str(root)], check=True)
            bin_dir = root / "bin"
            bin_dir.mkdir()
            fake_python = bin_dir / "python"
            fake_python.write_text(
                '#!/bin/bash\n'
                'if [[ "$*" == *" watch "* || "$1" == "run_local.py" ]]; then\n'
                '  echo "$BASHPID" >> "$MOCK_PIDS"\n'
                '  exec sleep 30\n'
                'fi\nexit 0\n', encoding="utf-8"
            )
            fake_python.chmod(0o755)
            for cmd, result in (("curl", "0"), ("pgrep", "1")):
                p = bin_dir / cmd
                p.write_text("#!/bin/bash\nexit " + result + "\n", encoding="utf-8")
                p.chmod(0o755)
            env = dict(os.environ, PATH=str(bin_dir)+":"+os.environ["PATH"],
                       GROWFIT_BACKUP_KEY="synthetic", MOCK_PIDS=str(root/"pids"),
                       GROWFIT_DB_PATH=str(root/"db.sqlite3"))
            (root/"db.sqlite3").write_bytes(b"synthetic")
            for path in ("tools/backup/start-watcher.sh", "tools/codespaces/startup.sh"):
                target = root / path
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text((backup.ROOT/path).read_text().replace("/tmp/growfit-", str(root)+"/growfit-"))
            # Run the watcher and server individually. The server's watcher call
            # is replaced with a no-op after the watcher's lock has been checked.
            try:
                for path, lock in (
                    ("tools/backup/start-watcher.sh", "growfit-backup-start.lock"),
                    ("tools/codespaces/startup.sh", "growfit-server-start.lock"),
                ):
                    subprocess.run(["bash", path], cwd=root, env=env, check=True,
                                   timeout=8, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
                    subprocess.run(["flock", "-n", str(root/lock), "true"], check=True, timeout=2)
                    if "start-watcher" in path:
                        (root/path).write_text("#!/bin/bash\nexit 0\n")
            finally:
                if (root/"pids").exists():
                    for pid in (root/"pids").read_text().splitlines():
                        try:
                            os.kill(int(pid), signal.SIGTERM)
                        except ProcessLookupError:
                            pass


    def test_staging_backup_uses_only_its_dedicated_key(self):
        staging_key = backup.Fernet.generate_key().decode("ascii")
        development_key = backup.Fernet.generate_key().decode("ascii")
        with patch.dict(os.environ, {
            "GROWFIT_ENV": "staging",
            "GROWFIT_STAGING_BACKUP_KEY": staging_key,
            "GROWFIT_BACKUP_KEY": development_key,
            "GROWFIT_DB_PATH": "/workspaces/.growfit-staging/data/growfit-staging.sqlite3",
        }), patch.object(backup, "BACKUP_BRANCH", "backup/staging-automatic"):
            selected = backup.get_key()
            self.assertEqual(selected._signing_key, backup.Fernet(staging_key.encode())._signing_key)

    def test_staging_backup_refuses_development_key_fallback(self):
        with patch.dict(os.environ, {
            "GROWFIT_ENV": "staging",
            "GROWFIT_STAGING_BACKUP_KEY": "",
            "GROWFIT_BACKUP_KEY": backup.Fernet.generate_key().decode("ascii"),
            "GROWFIT_DB_PATH": "/workspaces/.growfit-staging/data/growfit-staging.sqlite3",
        }), patch.object(backup, "BACKUP_BRANCH", "backup/staging-automatic"):
            with self.assertRaisesRegex(backup.BackupError, "GROWFIT_STAGING_BACKUP_KEY"):
                backup.get_key()

    def test_staging_backup_refuses_shared_branch_and_non_staging_database(self):
        with patch.dict(os.environ, {
            "GROWFIT_ENV": "staging",
            "GROWFIT_DB_PATH": "/workspaces/.growfit-staging/data/growfit-staging.sqlite3",
        }), patch.object(backup, "BACKUP_BRANCH", "backup/automatic"):
            with self.assertRaisesRegex(backup.BackupError, "only backup/staging-automatic"):
                backup.validate_backup_scope()
        with patch.dict(os.environ, {
            "GROWFIT_ENV": "staging",
            "GROWFIT_DB_PATH": "/workspaces/growfit-platform/backend/data/growfit.sqlite3",
        }), patch.object(backup, "BACKUP_BRANCH", "backup/staging-automatic"):
            with self.assertRaisesRegex(backup.BackupError, "not an isolated Staging database"):
                backup.validate_backup_scope()

    def test_development_backup_refuses_staging_branch(self):
        with patch.dict(os.environ, {
            "GROWFIT_ENV": "development",
            "GROWFIT_DB_PATH": "/workspaces/growfit-platform/backend/data/growfit.sqlite3",
        }), patch.object(backup, "BACKUP_BRANCH", "backup/staging-automatic"):
            with self.assertRaisesRegex(backup.BackupError, "Staging backup branch cannot be used"):
                backup.validate_backup_scope()


if __name__ == "__main__":
    unittest.main()
