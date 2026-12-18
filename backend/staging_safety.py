"""Fail-closed validation for an isolated GrowFit Staging SQLite database."""
from __future__ import annotations

import os
import sqlite3
from pathlib import Path

REQUIRED_TABLES = {
    "accounts",
    "admin_accounts",
    "sessions",
    "admin_sessions",
    "privacy_consents",
    "coach_student_links",
    "private_documents",
    "athlete_profiles",
    "athlete_assessments",
    "athlete_grants",
    "coach_student_messages",
    "privacy_requests",
}


def validate_staging_database(
    db_path: str | Path | None = None,
    marker_path: str | Path | None = None,
    *,
    repo_root: str | Path | None = None,
    expected_schema: int = 12,
) -> Path:
    """Validate Staging identity and an already initialized DB without creating it."""
    if os.environ.get("GROWFIT_ENV") != "staging":
        raise RuntimeError("Staging runtime refused: GROWFIT_ENV must equal 'staging'.")

    raw_db = str(db_path if db_path is not None else os.environ.get("GROWFIT_DB_PATH", "")).strip()
    raw_marker = str(marker_path if marker_path is not None else os.environ.get("GROWFIT_STAGING_MARKER", "")).strip()
    if not raw_db or not raw_marker:
        raise RuntimeError("Staging runtime requires explicit GROWFIT_DB_PATH and GROWFIT_STAGING_MARKER.")
    if not Path(raw_db).expanduser().is_absolute() or not Path(raw_marker).expanduser().is_absolute():
        raise RuntimeError("Staging database and marker paths must be absolute.")

    raw_db_path = Path(raw_db).expanduser()
    raw_marker_path = Path(raw_marker).expanduser()
    if raw_db_path.is_symlink() or raw_marker_path.is_symlink():
        raise RuntimeError("Staging database and marker must not be symbolic links.")

    db = raw_db_path.resolve()
    marker = raw_marker_path.resolve()
    root = Path(repo_root).resolve() if repo_root else Path(__file__).resolve().parents[1]

    if not db.is_file() or db.stat().st_size == 0:
        raise RuntimeError("Staging database is missing or empty; initialize it explicitly before startup.")
    if db.suffix.lower() not in (".sqlite", ".sqlite3", ".db"):
        raise RuntimeError("Staging database must be a SQLite database file.")
    if not any(part.lower() == "staging" or part.lower().startswith(".growfit-staging") or part.lower().endswith("-staging") or part.lower().startswith("staging-") for part in db.parts):
        raise RuntimeError("Staging database path must contain a dedicated 'staging' directory.")
    if db == root or root in db.parents:
        raise RuntimeError("Staging database must be outside the Git repository.")
    if marker.parent != db.parent or not marker.is_file():
        raise RuntimeError("Staging marker must exist beside the selected database.")
    if marker.read_text(encoding="utf-8").strip() != "GROWFIT_STAGING_ONLY":
        raise RuntimeError("Staging marker contents are invalid.")

    # Open read-only: startup validation must never create a missing SQLite file.
    uri = db.as_uri() + "?mode=ro"
    try:
        with sqlite3.connect(uri, uri=True, timeout=5) as con:
            integrity = con.execute("PRAGMA quick_check").fetchone()
            version = con.execute("PRAGMA user_version").fetchone()[0]
            tables = {
                row[0] for row in con.execute(
                    "SELECT name FROM sqlite_master WHERE type='table'"
                ).fetchall()
            }
    except sqlite3.Error as exc:
        raise RuntimeError(f"Staging database cannot be opened read-only: {exc}") from exc

    if not integrity or integrity[0] != "ok":
        raise RuntimeError("Staging database failed SQLite integrity check.")
    if version != expected_schema:
        raise RuntimeError(
            f"Staging schema mismatch: expected {expected_schema}, found {version}. "
            "Run an explicitly reviewed Staging migration before starting the server."
        )
    missing = sorted(REQUIRED_TABLES - tables)
    if missing:
        raise RuntimeError("Staging database is missing required tables: " + ", ".join(missing))
    return db
