"""Database safety: SQLite online backup (API, never a plain file copy) and requirement-change guard."""
import sqlite3
import time

REQUIREMENT_FILES = ("requirements.txt", "requirements-dev.txt", "backend/requirements.txt", "backend/requirements-dev.txt")


def backup(db_path, state_dir, keep=5):
    """Return backup path, or None if there is no database yet. Verifies the backup with integrity_check."""
    if not db_path.exists():
        return None
    out_dir = state_dir / "backups"
    out_dir.mkdir(parents=True, exist_ok=True)
    dest = out_dir / f"growfit-{time.strftime('%Y%m%d-%H%M%S')}.sqlite3"
    src = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    dst = sqlite3.connect(dest)
    try:
        src.backup(dst)
        result = dst.execute("PRAGMA integrity_check").fetchone()[0]
    finally:
        dst.close()
        src.close()
    if result != "ok":
        dest.unlink(missing_ok=True)
        raise RuntimeError(f"backup integrity check failed: {result}")
    for old in sorted(out_dir.glob("growfit-*.sqlite3"))[:-keep]:
        old.unlink(missing_ok=True)
    return dest


def requirements_changed(files):
    return [f for f in files if f in REQUIREMENT_FILES]
