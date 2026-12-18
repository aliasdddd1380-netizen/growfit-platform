#!/usr/bin/env python3
"""Read-only Staging runtime preflight."""
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
from db import SCHEMA_VERSION
from staging_safety import validate_staging_database

if __name__ == "__main__":
    path = validate_staging_database(repo_root=ROOT, expected_schema=SCHEMA_VERSION)
    print(f"STAGING PREFLIGHT PASS: {path} (schema {SCHEMA_VERSION})")
