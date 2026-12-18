#!/usr/bin/env python3
"""Explicitly initialize a NEW, empty Staging SQLite database; never imports Production data."""
from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
from db import migrate, SCHEMA_VERSION
from staging_safety import validate_staging_database


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--confirm-empty-staging", action="store_true",
                        help="Required acknowledgement that this creates a brand-new empty Staging DB.")
    args = parser.parse_args()
    if not args.confirm_empty_staging:
        parser.error("pass --confirm-empty-staging to acknowledge creation of an empty Staging database")
    if os.environ.get("GROWFIT_ENV") != "staging":
        raise SystemExit("REFUSED: GROWFIT_ENV must equal 'staging'.")

    raw_db = os.environ.get("GROWFIT_DB_PATH", "").strip()
    raw_marker = os.environ.get("GROWFIT_STAGING_MARKER", "").strip()
    if not raw_db or not raw_marker:
        raise SystemExit("REFUSED: explicitly set GROWFIT_DB_PATH and GROWFIT_STAGING_MARKER.")
    if not Path(raw_db).expanduser().is_absolute() or not Path(raw_marker).expanduser().is_absolute():
        raise SystemExit("REFUSED: both paths must be absolute.")

    db = Path(raw_db).expanduser()
    marker = Path(raw_marker).expanduser()
    if db.is_symlink() or marker.is_symlink():
        raise SystemExit("REFUSED: symbolic links are not allowed.")
    db = db.resolve()
    marker = marker.resolve()
    if db.suffix.lower() not in (".sqlite", ".sqlite3", ".db") or not any(p.lower() == "staging" or p.lower().startswith(".growfit-staging") or p.lower().endswith("-staging") or p.lower().startswith("staging-") for p in db.parts):
        raise SystemExit("REFUSED: database path must be a SQLite file inside a dedicated staging directory.")
    if db == ROOT or ROOT in db.parents:
        raise SystemExit("REFUSED: Staging database must be outside the Git repository.")
    if marker.parent != db.parent:
        raise SystemExit("REFUSED: marker must be in the same directory as the database.")
    if db.exists():
        raise SystemExit("REFUSED: database already exists; this initializer never overwrites a database.")

    db.parent.mkdir(parents=True, exist_ok=True)
    try:
        with marker.open("x", encoding="utf-8") as handle:
            handle.write("GROWFIT_STAGING_ONLY")
    except FileExistsError:
        if marker.read_text(encoding="utf-8").strip() != "GROWFIT_STAGING_ONLY":
            raise SystemExit("REFUSED: existing Staging marker has unexpected contents.")

    # This is the only command that creates the initial schema. No Production
    # path, backup restore, or source database is accepted by this interface.
    migrate(db)
    validated = validate_staging_database(
        db, marker, repo_root=ROOT, expected_schema=SCHEMA_VERSION
    )
    try:
        os.chmod(validated, 0o600)
    except OSError:
        pass
    print(f"Initialized isolated empty Staging database (schema {SCHEMA_VERSION}): {validated}")
    print("No Production database was read, copied, or modified.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
