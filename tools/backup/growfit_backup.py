#!/usr/bin/env python3
"""Encrypted, portable, automatic full-project + SQLite backup for GrowFit.

Backups are pushed to the private repository's dedicated backup/automatic branch.
The branch is rewritten as a bounded rolling snapshot set; only encrypted archives
are stored remotely. The Fernet key must come from GROWFIT_BACKUP_KEY.
"""
from __future__ import annotations

import argparse
import fcntl
import hashlib
import io
import json
import os
import shutil
import signal
import sqlite3
import subprocess
import sys
import tarfile
import tempfile
import threading
import time
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath

from cryptography.fernet import Fernet, InvalidToken

ROOT = Path(__file__).resolve().parents[2]
REPOSITORY = os.environ.get(
    "GROWFIT_BACKUP_REPOSITORY", "aliasdddd1380-netizen/growfit-platform"
)
BACKUP_BRANCH = os.environ.get("GROWFIT_BACKUP_BRANCH", "backup/staging-automatic" if os.environ.get("GROWFIT_ENV") == "staging" else "backup/automatic")
FORMAT = "growfit-full-backup-v1"
MAX_ENCRYPTED_BYTES = 90 * 1024 * 1024
MAX_ARCHIVE_MEMBERS = 50_000
MAX_ARCHIVE_MEMBER_BYTES = 128 * 1024 * 1024
MAX_ARCHIVE_TOTAL_BYTES = 512 * 1024 * 1024
DEFAULT_RETENTION = 7
# Previously authorized owner environment; other Codespaces require explicit handover.
PRIMARY_CODESPACE = os.environ.get("GROWFIT_PRIMARY_CODESPACE", "effective-space-parakeet-wvr4rv9gwq4pf9px5")
EXCLUDED_DIRS = {
    ".git", ".venv", "venv", "node_modules", "__pycache__", ".pytest_cache",
    ".mypy_cache", ".ruff_cache", ".tox", ".nox", ".cache", ".idea",
    ".vscode-server", ".next", ".nuxt", ".turbo", ".coverage", "coverage",
    ".ssh", ".aws", ".azure", ".kube",
}
EXCLUDED_NAMES = {".DS_Store", "Thumbs.db", ".netrc", ".git-credentials", ".npmrc", ".pypirc", "id_rsa", "id_ed25519", "credentials.json", "service-account.json", "secrets.json"}
DB_DEFAULT = ROOT / "backend" / "data" / "growfit.sqlite3"
LOCK_PATH = Path(tempfile.gettempdir()) / "growfit-auto-backup.lock"


class BackupError(RuntimeError):
    pass


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def timestamp() -> str:
    return utc_now().strftime("%Y%m%dT%H%M%S%fZ")


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def validate_backup_scope() -> None:
    """Keep Staging backups cryptographically and logically separate from Development."""
    staging = os.environ.get("GROWFIT_ENV") == "staging"
    db = database_path()
    if staging:
        if BACKUP_BRANCH != "backup/staging-automatic":
            raise BackupError("Staging backup refused: only backup/staging-automatic is permitted.")
        if db == ROOT or db.is_relative_to(ROOT) or not any(
            part.lower().startswith(".growfit-staging") or part.lower() == "staging"
            for part in db.parts
        ):
            raise BackupError("Staging backup refused: GROWFIT_DB_PATH is not an isolated Staging database.")
    elif BACKUP_BRANCH == "backup/staging-automatic":
        raise BackupError("Development backup refused: the Staging backup branch cannot be used here.")


def get_key() -> Fernet:
    staging = os.environ.get("GROWFIT_ENV") == "staging"
    variable = "GROWFIT_STAGING_BACKUP_KEY" if staging else "GROWFIT_BACKUP_KEY"
    value = os.environ.get(variable, "").strip()
    if not value:
        raise BackupError(
            variable + " is missing. Configure it as a Codespaces secret; "
            "never commit or paste the key into the repository."
        )
    validate_backup_scope()
    try:
        return Fernet(value.encode("ascii"))
    except (ValueError, UnicodeEncodeError) as exc:
        raise BackupError(variable + " is not a valid Fernet key.") from exc


def run_git(args: list[str], cwd: Path = ROOT, *, binary: bool = False):
    result = subprocess.run(
        ["git", *args],
        cwd=str(cwd),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=not binary,
        check=False,
    )
    if result.returncode:
        detail = result.stderr if not binary else result.stderr.decode("utf-8", "replace")
        raise BackupError("Git command failed: " + detail.strip()[-1600:])
    return result.stdout if binary else result.stdout.strip()


def git_bytes(args: list[str], git_dir: Path) -> bytes:
    result = subprocess.run(
        ["git", "--git-dir=" + str(git_dir), *args],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    if result.returncode:
        detail = result.stderr.decode("utf-8", "replace")
        raise BackupError("Could not read remote backup snapshot: " + detail.strip()[-1000:])
    return result.stdout


def database_path() -> Path:
    raw = os.environ.get("GROWFIT_DB_PATH", "").strip()
    path = Path(raw).expanduser() if raw else DB_DEFAULT
    if not path.is_absolute():
        path = ROOT / path
    return path.resolve()


def writer_identity() -> dict:
    validate_backup_scope()
    name = os.environ.get("CODESPACE_NAME", "").strip()
    if not name:
        raise BackupError("CODESPACE_NAME is required to authorize an automatic backup writer.")
    return {"codespace": name, "database": str(database_path()), "repository": REPOSITORY,
            "branch": BACKUP_BRANCH}


def writer_marker() -> Path:
    raw = Path(run_git(["rev-parse", "--git-path", "growfit-backup-writer.json"]))
    return (raw if raw.is_absolute() else ROOT / raw).resolve()


def require_writer() -> None:
    identity = writer_identity()
    try:
        saved = json.loads(writer_marker().read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise BackupError("BACKUP_WRITE_BLOCKED: this Codespace is not authorized. Restore first, then authorize-writer explicitly.") from exc
    if saved != identity:
        raise BackupError("BACKUP_WRITE_BLOCKED: writer identity or database path does not match. Restore and authorize explicitly.")


def authorize_writer(confirmation: str) -> None:
    identity = writer_identity()
    if confirmation != identity["codespace"]:
        raise BackupError("Writer authorization requires the exact current Codespace name.")
    get_key()
    validate_database(database_path())
    # Validate any existing remote backup with the same encryption key before allowing writes.
    if remote_branch_sha(remote_url()):
        _, _, encrypted = fetch_latest()
        verify_archive(decrypt_archive(encrypted))
    marker = writer_marker()
    with backup_lock():
        fd, temporary = tempfile.mkstemp(prefix="growfit-writer-", dir=marker.parent)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as stream:
                json.dump(identity, stream)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, marker)
        finally:
            Path(temporary).unlink(missing_ok=True)
    print("BACKUP_WRITER_AUTHORIZED: " + identity["codespace"])


def validate_database(path: Path) -> int:
    if not path.is_file():
        raise BackupError("GrowFit SQLite database was not found: " + str(path))
    uri = path.as_uri() + "?mode=ro"
    connection = sqlite3.connect(uri, uri=True, timeout=30)
    try:
        integrity = connection.execute("PRAGMA integrity_check").fetchone()
        if not integrity or integrity[0] != "ok":
            raise BackupError("SQLite integrity_check failed: " + repr(integrity))
        foreign = connection.execute("PRAGMA foreign_key_check").fetchone()
        if foreign:
            raise BackupError("SQLite foreign_key_check failed: " + repr(foreign))
        return int(connection.execute("PRAGMA user_version").fetchone()[0])
    finally:
        connection.close()


def make_database_snapshot(source: Path, destination: Path) -> tuple[str, int]:
    if not source.is_file():
        raise BackupError("Source database does not exist: " + str(source))
    destination.parent.mkdir(parents=True, exist_ok=True)
    src = sqlite3.connect(source.as_uri() + "?mode=ro", uri=True, timeout=30)
    dst = sqlite3.connect(str(destination), timeout=30)
    try:
        src.backup(dst)
        dst.commit()
        integrity = dst.execute("PRAGMA integrity_check").fetchone()
        if not integrity or integrity[0] != "ok":
            raise BackupError("Snapshot SQLite integrity_check failed.")
        foreign = dst.execute("PRAGMA foreign_key_check").fetchone()
        if foreign:
            raise BackupError("Snapshot SQLite foreign_key_check failed: " + repr(foreign))
        version = int(dst.execute("PRAGMA user_version").fetchone()[0])
    finally:
        dst.close()
        src.close()
    return sha256_file(destination), version


def excluded(relative: Path, *, for_archive: bool, db_path: Path) -> bool:
    parts = relative.parts
    if any(part in EXCLUDED_DIRS for part in parts):
        return True
    name = relative.name
    if name in EXCLUDED_NAMES:
        return True
    if name == ".env" or (name.startswith(".env.") and name != ".env.example"):
        return True
    if name.endswith((".pyc", ".pyo", ".log", ".pid", ".pid.lock")):
        return True
    if relative.suffix.lower() in {".pem", ".p12", ".pfx", ".key", ".kdbx"}:
        return True
    if for_archive:
        candidate = (ROOT / relative).resolve()
        if candidate in {
            db_path,
            Path(str(db_path) + "-wal").resolve(),
            Path(str(db_path) + "-shm").resolve(),
        }:
            return True
    return False


def project_files(*, for_archive: bool, db_path: Path):
    for current, dirs, files in os.walk(ROOT, topdown=True, followlinks=False):
        base = Path(current)
        rel_base = base.relative_to(ROOT)
        dirs[:] = sorted(
            name for name in dirs
            if not excluded(rel_base / name, for_archive=for_archive, db_path=db_path)
            and not (base / name).is_symlink()
        )
        for name in sorted(files):
            path = base / name
            relative = path.relative_to(ROOT)
            if path.is_symlink():
                continue
            if excluded(relative, for_archive=for_archive, db_path=db_path):
                continue
            if path.is_file():
                yield path, relative


def source_fingerprint(db_path: Path) -> str:
    digest = hashlib.sha256()
    try:
        digest.update(run_git(["branch", "--show-current"]).encode("utf-8"))
        digest.update(run_git(["rev-parse", "HEAD"]).encode("ascii"))
    except BackupError:
        pass
    for path, relative in project_files(for_archive=False, db_path=db_path):
        try:
            stat = path.stat()
        except FileNotFoundError:
            continue
        digest.update(relative.as_posix().encode("utf-8", "surrogateescape"))
        digest.update(b"\0")
        digest.update(str(stat.st_size).encode("ascii"))
        digest.update(b":")
        digest.update(str(stat.st_mtime_ns).encode("ascii"))
        digest.update(b"\n")
    if db_path.is_file() and not db_path.is_relative_to(ROOT):
        stat = db_path.stat()
        digest.update(str(db_path).encode("utf-8"))
        digest.update(str(stat.st_size).encode())
        digest.update(str(stat.st_mtime_ns).encode())
    for sidecar in (Path(str(db_path) + "-wal"), Path(str(db_path) + "-shm")):
        if sidecar.is_file():
            stat = sidecar.stat()
            digest.update(sidecar.name.encode())
            digest.update(str(stat.st_size).encode())
            digest.update(str(stat.st_mtime_ns).encode())
    return digest.hexdigest()


def add_bytes_to_tar(archive: tarfile.TarFile, name: str, data: bytes) -> None:
    info = tarfile.TarInfo(name)
    info.size = len(data)
    info.mode = 0o600 if name.endswith("growfit.sqlite3") else 0o644
    info.mtime = int(time.time())
    archive.addfile(info, io.BytesIO(data))


def build_encrypted_archive(reason: str, db_path: Path, key: Fernet):
    temp = tempfile.TemporaryDirectory(prefix="growfit-backup-build-")
    temp_path = Path(temp.name)
    snapshot = temp_path / "growfit.sqlite3"
    archive_path = temp_path / "growfit-full.tar.gz"
    db_hash, schema_version = make_database_snapshot(db_path, snapshot)
    branch = run_git(["branch", "--show-current"]) or "detached"
    try:
        commit = run_git(["rev-parse", "HEAD"])
    except BackupError:
        commit = "unknown"
    fingerprint = source_fingerprint(db_path)
    file_count = 0
    archive_manifest = {
        "format": FORMAT,
        "repository": REPOSITORY,
        "created_at": utc_now().isoformat(),
        "reason": reason,
        "source_branch": branch,
        "source_commit": commit,
        "database_path": "backend/data/growfit.sqlite3",
        "database_sha256": db_hash,
        "database_schema_version": schema_version,
        "source_fingerprint": fingerprint,
    }
    with tarfile.open(archive_path, "w:gz", compresslevel=6) as archive:
        for path, relative in project_files(for_archive=True, db_path=db_path):
            archive.add(path, arcname=relative.as_posix(), recursive=False)
            file_count += 1
        archive.add(snapshot, arcname="backend/data/growfit.sqlite3", recursive=False)
        add_bytes_to_tar(
            archive,
            "GROWFIT_BACKUP_MANIFEST.json",
            json.dumps(archive_manifest, ensure_ascii=False, indent=2).encode("utf-8"),
        )
    encrypted = key.encrypt(archive_path.read_bytes())
    if len(encrypted) > MAX_ENCRYPTED_BYTES:
        temp.cleanup()
        raise BackupError(
            "Encrypted backup exceeds 90 MiB. Configure external object storage before continuing."
        )
    metadata = {
        "created_at": archive_manifest["created_at"],
        "reason": reason,
        "source_branch": branch,
        "source_commit": commit,
        "source_fingerprint": fingerprint,
        "database_sha256": db_hash,
        "database_schema_version": schema_version,
        "project_file_count": file_count,
        "encrypted_sha256": hashlib.sha256(encrypted).hexdigest(),
        "encrypted_size_bytes": len(encrypted),
    }
    return temp, encrypted, metadata


def remote_url() -> str:
    validate_backup_scope()
    return run_git(["remote", "get-url", "origin"])


def git_auth_args() -> list[str]:
    """Reuse this Codespace clone's GitHub credential configuration in temp repos."""
    args = []
    for key in ("credential.helper", "http.https://github.com/.extraheader"):
        result = subprocess.run(
            ["git", "config", "--get-all", key],
            cwd=str(ROOT), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            text=True, check=False,
        )
        if result.returncode == 0:
            for value in result.stdout.splitlines():
                args.extend(["-c", key + "=" + value])
    return args


def remote_branch_sha(url: str) -> str:
    result = subprocess.run(
        ["git", *git_auth_args(), "ls-remote", url, "refs/heads/" + BACKUP_BRANCH],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        check=False,
    )
    if result.returncode:
        raise BackupError("Cannot inspect remote backup branch: " + result.stderr.strip()[-1200:])
    line = result.stdout.strip().splitlines()
    return line[0].split()[0] if line else ""


def read_remote_snapshot(url: str, branch_sha: str, *, include_files: bool = True, max_files: int | None = None):
    if not branch_sha:
        return None, {}
    with tempfile.TemporaryDirectory(prefix="growfit-backup-fetch-") as td:
        bare = Path(td) / "backup.git"
        subprocess.run(["git", "init", "--bare", str(bare)], check=True, capture_output=True)
        result = subprocess.run(
            ["git", *git_auth_args(), "--git-dir=" + str(bare), "fetch", "--depth=1", url,
             "refs/heads/" + BACKUP_BRANCH],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=False,
        )
        if result.returncode:
            raise BackupError("Cannot fetch remote backup branch: " + result.stderr.strip()[-1200:])
        raw = git_bytes(["show", "FETCH_HEAD:manifest.json"], bare)
        try:
            manifest = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise BackupError("Remote backup manifest is invalid; refusing to overwrite it.") from exc
        if manifest.get("format") != FORMAT or manifest.get("repository") != REPOSITORY:
            raise BackupError("Remote backup branch belongs to another format or repository; refusing to overwrite.")
        snapshots = {}
        if include_files:
            entries = manifest.get("snapshots", [])
            if max_files is not None:
                entries = entries[:max_files]
            for entry in entries:
                name = entry.get("file", "")
                safe = PurePosixPath(name)
                if safe.is_absolute() or ".." in safe.parts or not name.startswith("snapshots/"):
                    raise BackupError("Remote backup manifest contains an unsafe snapshot path.")
                snapshots[name] = git_bytes(["show", "FETCH_HEAD:" + name], bare)
        return manifest, snapshots


def publish_encrypted_backup(encrypted: bytes, metadata: dict, retention: int, *, force: bool = False) -> dict:
    if not 1 <= retention <= 14:
        raise BackupError("Retention must be between 1 and 14 snapshots.")
    url = remote_url()
    old_sha = remote_branch_sha(url)
    old_manifest, old_files = read_remote_snapshot(url, old_sha, max_files=max(0, retention - 1))
    if not force and old_manifest and old_manifest.get("source_fingerprint") == metadata["source_fingerprint"]:
        return {"status": "unchanged", "created_at": old_manifest.get("created_at"), "branch": BACKUP_BRANCH}
    stamp = timestamp()
    new_path = "snapshots/" + stamp + ".gfbak"
    new_entry = {
        "file": new_path,
        "created_at": metadata["created_at"],
        "sha256": metadata["encrypted_sha256"],
        "bytes": metadata["encrypted_size_bytes"],
        "source_branch": metadata["source_branch"],
        "source_commit": metadata["source_commit"],
        "database_schema_version": metadata["database_schema_version"],
    }
    previous_entries = old_manifest.get("snapshots", []) if old_manifest else []
    kept_entries = previous_entries[: max(0, retention - 1)]
    kept_files = {}
    for entry in kept_entries:
        path = entry["file"]
        if path not in old_files:
            raise BackupError("A retained remote backup object is missing; refusing to prune history.")
        kept_files[path] = old_files[path]
    with tempfile.TemporaryDirectory(prefix="growfit-backup-push-") as td:
        work = Path(td) / "repo"
        work.mkdir()
        subprocess.run(["git", "init", "-b", "backup-snapshot", str(work)], check=True, capture_output=True)
        subprocess.run(["git", "config", "user.name", "GrowFit Backup Bot"], cwd=work, check=True)
        subprocess.run(["git", "config", "user.email", "growfit-backup@users.noreply.github.com"], cwd=work, check=True)
        (work / "snapshots").mkdir()
        for path, data in kept_files.items():
            target = work / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
        target = work / new_path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(encrypted)
        snapshots = [new_entry] + kept_entries
        manifest = {
            "format": FORMAT,
            "repository": REPOSITORY,
            "branch": BACKUP_BRANCH,
            "created_at": metadata["created_at"],
            "reason": metadata["reason"],
            "source_branch": metadata["source_branch"],
            "source_commit": metadata["source_commit"],
            "source_fingerprint": metadata["source_fingerprint"],
            "database_sha256": metadata["database_sha256"],
            "database_schema_version": metadata["database_schema_version"],
            "project_file_count": metadata["project_file_count"],
            "retention": retention,
            "snapshots": snapshots,
        }
        (work / "manifest.json").write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        run_git(["add", "-A"], cwd=work)
        run_git(["commit", "-m", "backup: encrypted GrowFit snapshot " + stamp], cwd=work)
        new_commit = run_git(["rev-parse", "HEAD"], cwd=work)
        lease = "refs/heads/" + BACKUP_BRANCH + ":" + old_sha
        result = subprocess.run(
            ["git", *git_auth_args(), "push", "--force-with-lease=" + lease, url,
             "HEAD:refs/heads/" + BACKUP_BRANCH],
            cwd=str(work), stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, check=False,
        )
        if result.returncode:
            raise BackupError("Backup push failed: " + result.stderr.strip()[-1600:])
        verified_sha = remote_branch_sha(url)
        if verified_sha != new_commit:
            raise BackupError("Remote backup verification failed after push.")
    return {
        "status": "uploaded",
        "branch": BACKUP_BRANCH,
        "commit": new_commit,
        "file": new_path,
        "retained": len(snapshots),
        "bytes": metadata["encrypted_size_bytes"],
        "created_at": metadata["created_at"],
    }


@contextmanager
def backup_lock():
    fd = os.open(LOCK_PATH, os.O_CREAT | os.O_RDWR, 0o600)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        yield
    finally:
        fcntl.flock(fd, fcntl.LOCK_UN)
        os.close(fd)


def do_backup(reason: str, retention: int = DEFAULT_RETENTION, force: bool = False):
    key = get_key()
    db_path = database_path()
    with backup_lock():
        require_writer()
        temp, encrypted, metadata = build_encrypted_archive(reason, db_path, key)
        try:
            if not force:
                result = publish_encrypted_backup(encrypted, metadata, retention, force=False)
            else:
                result = publish_encrypted_backup(encrypted, metadata, retention, force=True)
        finally:
            temp.cleanup()
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return result


def fetch_latest():
    url = remote_url()
    sha = remote_branch_sha(url)
    if not sha:
        raise BackupError("No remote backup exists yet on " + BACKUP_BRANCH)
    with tempfile.TemporaryDirectory(prefix="growfit-backup-latest-") as td:
        bare = Path(td) / "backup.git"
        subprocess.run(["git", "init", "--bare", str(bare)], check=True, capture_output=True)
        result = subprocess.run(
            ["git", *git_auth_args(), "--git-dir=" + str(bare), "fetch", "--depth=1", url,
             "refs/heads/" + BACKUP_BRANCH],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=False,
        )
        if result.returncode:
            raise BackupError("Could not fetch remote backup: " + result.stderr.strip()[-1200:])
        raw = git_bytes(["show", "FETCH_HEAD:manifest.json"], bare)
        manifest = json.loads(raw.decode("utf-8"))
        if manifest.get("format") != FORMAT or manifest.get("repository") != REPOSITORY:
            raise BackupError("Remote backup manifest is not a GrowFit backup.")
        entries = manifest.get("snapshots", [])
        if not entries:
            raise BackupError("Remote backup manifest contains no snapshots.")
        latest = entries[0]
        data = git_bytes(["show", "FETCH_HEAD:" + latest["file"]], bare)
        if len(data) > MAX_ENCRYPTED_BYTES:
            raise BackupError("Encrypted backup exceeds the permitted download size.")
        if hashlib.sha256(data).hexdigest() != latest["sha256"]:
            raise BackupError("Encrypted backup checksum mismatch.")
        return manifest, latest, data


def decrypt_archive(data: bytes) -> bytes:
    try:
        return get_key().decrypt(data)
    except InvalidToken as exc:
        raise BackupError("Backup decryption failed. Check GROWFIT_BACKUP_KEY; do not generate a new key.") from exc


def _validate_archive_member(
    member: tarfile.TarInfo, seen: set[str], total_bytes: int, member_count: int
) -> int:
    """Validate one TAR header and return the updated aggregate file size."""
    if member_count > MAX_ARCHIVE_MEMBERS:
        raise BackupError("Archive contains too many members.")

    raw_name = member.name
    # Tar directory names may end in one slash; normalize that conventional form.
    normalized_name = raw_name[:-1] if member.isdir() and raw_name.endswith("/") else raw_name
    if (not normalized_name or "\\" in normalized_name or "\x00" in normalized_name
            or normalized_name.startswith("/")
            or any(part in ("", ".", "..") for part in normalized_name.split("/"))):
        raise BackupError("Archive contains an unsafe path.")
    path = PurePosixPath(normalized_name)
    if path.is_absolute() or ".." in path.parts or (path.parts and ":" in path.parts[0]):
        raise BackupError("Archive contains an unsafe path.")

    normalized = path.as_posix()
    if normalized in seen:
        raise BackupError("Archive contains duplicate paths.")
    seen.add(normalized)

    if not (member.isfile() or member.isdir()):
        raise BackupError("Archive contains an unsupported link or device entry.")
    if member.size < 0 or member.size > MAX_ARCHIVE_MEMBER_BYTES:
        raise BackupError("Archive member exceeds the permitted size.")
    if member.isdir() and member.size != 0:
        raise BackupError("Archive directory entry has an invalid size.")

    total_bytes += member.size
    if total_bytes > MAX_ARCHIVE_TOTAL_BYTES:
        raise BackupError("Archive exceeds the permitted total extracted size.")
    return total_bytes


def validate_archive_stream(archive_bytes: bytes) -> None:
    """Preflight TAR headers in streaming mode, without caching an unbounded member list."""
    seen: set[str] = set()
    total_bytes = 0
    member_count = 0
    try:
        with tarfile.open(fileobj=io.BytesIO(archive_bytes), mode="r|gz") as archive:
            for member in archive:
                member_count += 1
                total_bytes = _validate_archive_member(
                    member, seen, total_bytes, member_count
                )
    except (tarfile.TarError, OSError, EOFError) as exc:
        raise BackupError("Backup archive is malformed or truncated.") from exc


def validated_archive_members(archive: tarfile.TarFile) -> list[tarfile.TarInfo]:
    """Validate members after a bounded streaming preflight has completed."""
    members = archive.getmembers()
    seen: set[str] = set()
    total_bytes = 0
    for index, member in enumerate(members, start=1):
        total_bytes = _validate_archive_member(member, seen, total_bytes, index)
    return members


def safe_extract(archive_bytes: bytes, destination: Path) -> None:
    """Extract a verified backup while bounding paths, file types and disk use."""
    validate_archive_stream(archive_bytes)
    destination = destination.expanduser().resolve()
    destination.mkdir(parents=True, exist_ok=True)
    if any(destination.iterdir()):
        raise BackupError("Restore destination must be empty before extraction.")

    with tarfile.open(fileobj=io.BytesIO(archive_bytes), mode="r:gz") as archive:
        members = validated_archive_members(archive)
        for member in members:
            raw_name = member.name[:-1] if member.isdir() and member.name.endswith("/") else member.name
            target = (destination / Path(*PurePosixPath(raw_name).parts)).resolve()
            if not target.is_relative_to(destination):
                raise BackupError("Archive contains a path outside the restore destination.")

        archive.extractall(destination, members=members, filter="data")


def verify_archive(archive_bytes: bytes) -> dict:
    validate_archive_stream(archive_bytes)
    with tarfile.open(fileobj=io.BytesIO(archive_bytes), mode="r:gz") as archive:
        members = validated_archive_members(archive)
        database_members = [
            member for member in members
            if member.name.rstrip("/") == "backend/data/growfit.sqlite3"
        ]
        if len(database_members) != 1 or not database_members[0].isfile():
            raise BackupError("Database snapshot is missing or invalid in the archive.")
        member = database_members[0]
        stream = archive.extractfile(member)
        if stream is None:
            raise BackupError("Cannot read database snapshot from archive.")
        with tempfile.TemporaryDirectory(prefix="growfit-backup-verify-") as td:
            db = Path(td) / "verify.sqlite3"
            data = stream.read(MAX_ARCHIVE_MEMBER_BYTES + 1)
            if len(data) > MAX_ARCHIVE_MEMBER_BYTES:
                raise BackupError("Database snapshot exceeds the permitted size.")
            db.write_bytes(data)
            schema = validate_database(db)
            return {
                "archive_members": len(members),
                "database_integrity": "ok",
                "database_schema_version": schema,
                "database_sha256": sha256_file(db),
            }


def revoke_restored_credentials(db_path: Path) -> dict[str, int]:
    """Invalidate browser sessions and password-reset tokens after any restore.

    The encrypted archive is verified before this function is called. Restored
    bearer/cookie credentials must not become usable again in a recovered
    Codespace or a manually restored deployment.
    """
    if not db_path.is_file():
        raise BackupError("Cannot revoke restored credentials: database is missing.")

    connection = sqlite3.connect(str(db_path), timeout=5)
    try:
        connection.execute("PRAGMA foreign_keys=ON")
        tables = {
            row[0]
            for row in connection.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            ).fetchall()
        }
        required = {"sessions", "admin_sessions", "password_resets"}
        missing = sorted(required - tables)
        if missing:
            raise BackupError(
                "Cannot safely restore authentication state; required tables are missing: "
                + ", ".join(missing)
            )

        connection.execute("BEGIN IMMEDIATE")
        revoked = {}
        for table in ("sessions", "admin_sessions", "password_resets"):
            cursor = connection.execute("DELETE FROM " + table)
            revoked[table] = max(cursor.rowcount, 0)

        integrity = connection.execute("PRAGMA integrity_check").fetchone()
        foreign_key_errors = connection.execute("PRAGMA foreign_key_check").fetchall()
        if not integrity or integrity[0] != "ok" or foreign_key_errors:
            raise BackupError(
                "Restored database failed integrity checks after credential revocation."
            )
        connection.commit()
        return revoked
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def restore_backup(destination: Path) -> None:
    manifest, latest, encrypted = fetch_latest()
    archive_bytes = decrypt_archive(encrypted)
    verification = verify_archive(archive_bytes)
    destination = destination.expanduser().resolve()
    if destination.exists() and (not destination.is_dir() or any(destination.iterdir())):
        raise BackupError("Restore destination is not empty: " + str(destination))
    safe_extract(archive_bytes, destination)
    restored_db = destination / "backend" / "data" / "growfit.sqlite3"
    validate_database(restored_db)
    revoked = revoke_restored_credentials(restored_db)
    schema_version = validate_database(restored_db)
    print(json.dumps({
        "status": "restored",
        "destination": str(destination),
        "backup_created_at": latest["created_at"],
        "source_branch": latest.get("source_branch"),
        "source_commit": latest.get("source_commit"),
        "verification": verification,
        "database_schema_version": schema_version,
        "restored_database_sha256": sha256_file(restored_db),
        "revoked_auth_state": revoked,
        "note": "Restored into a separate directory; the current project was not overwritten. All restored user/admin sessions and password-reset tokens were invalidated.",
    }, ensure_ascii=False, indent=2))



def bootstrap_writer_from_backup() -> None:
    """Safely recover the designated or previously authorized Codespace.

    A missing database is restored from the encrypted snapshot. An existing
    database is never overwritten: it must match the latest backup byte-for-byte
    after a consistent SQLite snapshot before this Codespace can be authorized.
    """
    identity = writer_identity()
    try:
        require_writer()
        # A valid marker can outlive a deleted database after a workspace
        # rebuild. Rehydrate the DB before declaring this Codespace ready.
        if database_path().is_file():
            validate_database(database_path())
            print(json.dumps({
                "status": "already-authorized",
                "codespace": identity["codespace"],
            }, ensure_ascii=False, indent=2))
            return
    except BackupError as exc:
        if "BACKUP_WRITE_BLOCKED" not in str(exc):
            raise
        if identity["codespace"] != PRIMARY_CODESPACE:
            raise BackupError("BACKUP_WRITE_BLOCKED: automatic writer recovery is restricted to the designated primary Codespace; explicit handover is required.") from exc

    manifest, latest, encrypted = fetch_latest()
    archive_bytes = decrypt_archive(encrypted)
    verification = verify_archive(archive_bytes)
    expected_hash = verification["database_sha256"]
    manifest_hash = manifest.get("database_sha256")
    if manifest_hash and manifest_hash != expected_hash:
        raise BackupError("Backup manifest database hash does not match the verified archive.")

    db_path = database_path()
    if db_path.exists():
        if not db_path.is_file():
            raise BackupError("Database path exists but is not a regular file; refusing automatic restore.")
        with tempfile.TemporaryDirectory(prefix="growfit-local-db-check-") as td:
            snapshot = Path(td) / "local.sqlite3"
            local_hash, _ = make_database_snapshot(db_path, snapshot)
        if local_hash != expected_hash:
            raise BackupError(
                "Existing database differs from the latest verified backup. "
                "It was not overwritten and this Codespace was not authorized."
            )
        outcome = "matched-existing-database"
    else:
        sidecars = (Path(str(db_path) + "-wal"), Path(str(db_path) + "-shm"))
        if any(path.exists() for path in sidecars):
            raise BackupError("SQLite sidecar exists without the database; refusing automatic restore.")
        with tempfile.TemporaryDirectory(prefix="growfit-bootstrap-restore-") as td:
            restore_root = Path(td) / "snapshot"
            safe_extract(archive_bytes, restore_root)
            restored_db = restore_root / "backend" / "data" / "growfit.sqlite3"
            validate_database(restored_db)
            if sha256_file(restored_db) != expected_hash:
                raise BackupError("Restored database hash does not match the verified backup.")
            db_path.parent.mkdir(parents=True, exist_ok=True)
            fd, temporary_name = tempfile.mkstemp(
                prefix=".growfit-restore-", dir=str(db_path.parent)
            )
            temporary = Path(temporary_name)
            try:
                with os.fdopen(fd, "wb") as destination, restored_db.open("rb") as source:
                    shutil.copyfileobj(source, destination)
                    destination.flush()
                    os.fsync(destination.fileno())
                os.chmod(temporary, 0o600)
                try:
                    # A hard link is atomic and refuses to replace a database
                    # that appeared after the initial existence check.
                    os.link(temporary, db_path)
                except FileExistsError as exc:
                    raise BackupError(
                        "A database appeared during restore; refusing to overwrite it."
                    ) from exc
            finally:
                temporary.unlink(missing_ok=True)
        validate_database(db_path)
        outcome = "restored-from-verified-backup"

    # The backup hash was checked before changing authentication state. A fresh
    # Codespace must not inherit live browser/admin sessions or reset tokens.
    revoked = revoke_restored_credentials(db_path)
    schema_version = validate_database(db_path)

    # Re-snapshot the sanitized database before creating the local writer marker.
    with tempfile.TemporaryDirectory(prefix="growfit-bootstrap-final-check-") as td:
        snapshot = Path(td) / "final.sqlite3"
        final_hash, _ = make_database_snapshot(db_path, snapshot)

    authorize_writer(identity["codespace"])
    print(json.dumps({
        "status": outcome,
        "codespace": identity["codespace"],
        "database": str(db_path),
        "database_sha256": final_hash,
        "backup_database_sha256": expected_hash,
        "database_schema_version": schema_version,
        "revoked_auth_state": revoked,
        "backup_created_at": latest.get("created_at"),
        "source_branch": latest.get("source_branch"),
        "source_commit": latest.get("source_commit"),
        "writer_authorized": True,
    }, ensure_ascii=False, indent=2))

def status() -> None:
    url = remote_url()
    sha = remote_branch_sha(url)
    if not sha:
        print(json.dumps({"status": "no-backup-yet", "branch": BACKUP_BRANCH}, indent=2))
        return
    manifest, _ = read_remote_snapshot(url, sha, include_files=False)
    print(json.dumps({
        "status": "available",
        "branch": BACKUP_BRANCH,
        "remote_commit": sha,
        "latest": manifest.get("snapshots", [None])[0],
        "retained": len(manifest.get("snapshots", [])),
        "database_schema_version": manifest.get("database_schema_version"),
        "source_branch": manifest.get("source_branch"),
    }, ensure_ascii=False, indent=2))


def file_fingerprint() -> str:
    return source_fingerprint(database_path())


def watch(interval: int, settle: int, periodic: int, retention: int) -> None:
    stop_event = threading.Event()

    def request_stop(_signum, _frame):
        print("Backup watcher received shutdown signal.", flush=True)
        stop_event.set()

    signal.signal(signal.SIGTERM, request_stop)
    signal.signal(signal.SIGINT, request_stop)
    baseline = file_fingerprint()
    last_attempt = 0.0
    last_success_fingerprint = None
    dirty_since = None

    def attempt(reason: str) -> bool:
        nonlocal last_attempt, last_success_fingerprint
        last_attempt = time.monotonic()
        if not database_path().is_file():
            print("BACKUP_WAITING: GrowFit database is not present yet; waiting for restore.", flush=True)
            return False
        before = file_fingerprint()
        try:
            result = do_backup(reason, retention=retention)
            after = file_fingerprint()
            if result.get("status") in ("uploaded", "unchanged"):
                last_success_fingerprint = before
                if after != before:
                    print("Files changed during backup; another snapshot will be scheduled.", flush=True)
                return after == before
        except Exception as exc:
            print("BACKUP_ERROR: " + str(exc), flush=True)
        return False

    print(
        "GrowFit backup watcher started: interval=%ss settle=%ss periodic=%ss"
        % (interval, settle, periodic),
        flush=True,
    )
    if database_path().is_file():
        initial_ok = attempt("codespace-start")
        if not initial_ok:
            dirty_since = time.monotonic()
    else:
        print("BACKUP_WAITING: no database yet; watcher will back up after database restore.", flush=True)
    baseline = file_fingerprint()
    last_attempt = time.monotonic()

    while not stop_event.wait(interval):
        current = file_fingerprint()
        now = time.monotonic()
        if current != baseline:
            baseline = current
            dirty_since = now
        if dirty_since is not None and now - dirty_since >= settle:
            if not database_path().is_file():
                print("BACKUP_WAITING: database is missing; waiting instead of retrying repeatedly.", flush=True)
                dirty_since = None
            else:
                ok = attempt("filesystem-change")
                baseline = file_fingerprint()
                dirty_since = None if ok else time.monotonic()
        if periodic > 0 and now - last_attempt >= periodic:
            ok = attempt("periodic")
            baseline = file_fingerprint()
            if not ok:
                dirty_since = time.monotonic()
        if stop_event.is_set():
            break

    current = file_fingerprint()
    if dirty_since is not None or current != last_success_fingerprint:
        print("Final shutdown backup attempt.", flush=True)
        attempt("codespace-shutdown")
    print("GrowFit backup watcher stopped.", flush=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("keygen", help="Generate a Fernet key; store it only in Codespaces Secrets.")
    authorize_parser = commands.add_parser("authorize-writer", help="Authorize this Codespace after confirming its database is the authoritative copy.")
    authorize_parser.add_argument("--codespace", required=True)
    commands.add_parser("writer-check", help="Check whether this Codespace may publish backups.")
    commands.add_parser("bootstrap-writer", help="Restore or verify the trusted database snapshot, then authorize this Codespace.")
    backup_parser = commands.add_parser("backup", help="Create and upload a full encrypted backup.")
    backup_parser.add_argument("--reason", default="manual")
    backup_parser.add_argument("--retention", type=int, default=DEFAULT_RETENTION)
    backup_parser.add_argument("--force", action="store_true")
    watch_parser = commands.add_parser("watch", help="Watch project changes and back them up automatically.")
    watch_parser.add_argument("--interval", type=int, default=10)
    watch_parser.add_argument("--settle", type=int, default=45)
    watch_parser.add_argument("--periodic", type=int, default=1800)
    watch_parser.add_argument("--retention", type=int, default=DEFAULT_RETENTION)
    commands.add_parser("status", help="Show the remote backup status.")
    commands.add_parser("verify", help="Decrypt and verify the latest remote backup.")
    restore_parser = commands.add_parser("restore", help="Restore to a new, separate directory.")
    restore_parser.add_argument(
        "--destination",
        default=str(ROOT.parent / ("growfit-restore-" + timestamp())),
    )
    args = parser.parse_args()

    try:
        if args.command == "keygen":
            print(Fernet.generate_key().decode("ascii"))
        elif args.command == "authorize-writer":
            authorize_writer(args.codespace)
        elif args.command == "writer-check":
            require_writer()
            print("BACKUP_WRITER_AUTHORIZED")
        elif args.command == "bootstrap-writer":
            bootstrap_writer_from_backup()
        elif args.command == "backup":
            do_backup(args.reason, args.retention, args.force)
        elif args.command == "watch":
            if args.interval < 2 or args.settle < 5 or args.periodic < 0:
                raise BackupError("Invalid watcher timing values.")
            require_writer()
            watch(args.interval, args.settle, args.periodic, args.retention)
        elif args.command == "status":
            status()
        elif args.command == "verify":
            manifest, latest, encrypted = fetch_latest()
            result = verify_archive(decrypt_archive(encrypted))
            result.update({
                "status": "verified",
                "created_at": latest["created_at"],
                "source_branch": latest.get("source_branch"),
                "source_commit": latest.get("source_commit"),
            })
            print(json.dumps(result, ensure_ascii=False, indent=2))
        elif args.command == "restore":
            restore_backup(Path(args.destination))
        return 0
    except (BackupError, OSError, sqlite3.Error, tarfile.TarError, InvalidToken) as exc:
        print("GROWFIT_BACKUP_FAILED: " + str(exc), file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
