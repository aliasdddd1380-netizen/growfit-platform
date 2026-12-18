import sqlite3
import pytest

from backend.db import migrate
from backend.staging_safety import validate_staging_database


def setup_staging(tmp_path, monkeypatch):
    repo = tmp_path / "repo"
    repo.mkdir()
    db_dir = tmp_path / "isolated-staging" / "data"
    db_dir.mkdir(parents=True)
    db = db_dir / "growfit-staging.sqlite3"
    marker = db_dir / ".growfit-staging-marker"
    marker.write_text("GROWFIT_STAGING_ONLY", encoding="utf-8")
    monkeypatch.setenv("GROWFIT_ENV", "staging")
    monkeypatch.setenv("GROWFIT_DB_PATH", str(db))
    monkeypatch.setenv("GROWFIT_STAGING_MARKER", str(marker))
    migrate(db)
    return db, marker, repo


def test_staging_accepts_initialized_isolated_database(tmp_path, monkeypatch):
    db, marker, repo = setup_staging(tmp_path, monkeypatch)
    assert validate_staging_database(db, marker, repo_root=repo) == db.resolve()


def test_staging_requires_explicit_environment(tmp_path, monkeypatch):
    db, marker, repo = setup_staging(tmp_path, monkeypatch)
    monkeypatch.setenv("GROWFIT_ENV", "development")
    with pytest.raises(RuntimeError, match="GROWFIT_ENV"):
        validate_staging_database(db, marker, repo_root=repo)


def test_staging_refuses_missing_database_without_creating_it(tmp_path, monkeypatch):
    repo = tmp_path / "repo"
    repo.mkdir()
    db_dir = tmp_path / "isolated-staging" / "data"
    db_dir.mkdir(parents=True)
    db = db_dir / "growfit.sqlite3"
    marker = db_dir / ".growfit-staging-marker"
    marker.write_text("GROWFIT_STAGING_ONLY", encoding="utf-8")
    monkeypatch.setenv("GROWFIT_ENV", "staging")
    monkeypatch.setenv("GROWFIT_DB_PATH", str(db))
    monkeypatch.setenv("GROWFIT_STAGING_MARKER", str(marker))
    with pytest.raises(RuntimeError, match="missing or empty"):
        validate_staging_database(repo_root=repo)
    assert not db.exists()


def test_staging_rejects_marker_mismatch(tmp_path, monkeypatch):
    db, marker, repo = setup_staging(tmp_path, monkeypatch)
    marker.write_text("NOT_STAGING", encoding="utf-8")
    with pytest.raises(RuntimeError, match="contents are invalid"):
        validate_staging_database(db, marker, repo_root=repo)


def test_staging_rejects_database_outside_staging_directory(tmp_path, monkeypatch):
    repo = tmp_path / "repo"
    repo.mkdir()
    db_dir = tmp_path / "data"
    db_dir.mkdir()
    db = db_dir / "growfit.sqlite3"
    marker = db_dir / ".growfit-staging-marker"
    marker.write_text("GROWFIT_STAGING_ONLY", encoding="utf-8")
    migrate(db)
    monkeypatch.setenv("GROWFIT_ENV", "staging")
    monkeypatch.setenv("GROWFIT_DB_PATH", str(db))
    monkeypatch.setenv("GROWFIT_STAGING_MARKER", str(marker))
    with pytest.raises(RuntimeError, match="dedicated 'staging'"):
        validate_staging_database(db, marker, repo_root=repo)


def test_staging_rejects_repository_local_database(tmp_path, monkeypatch):
    repo = tmp_path / "repo"
    db_dir = repo / "staging" / "data"
    db_dir.mkdir(parents=True)
    db = db_dir / "growfit.sqlite3"
    marker = db_dir / ".growfit-staging-marker"
    marker.write_text("GROWFIT_STAGING_ONLY", encoding="utf-8")
    migrate(db)
    monkeypatch.setenv("GROWFIT_ENV", "staging")
    monkeypatch.setenv("GROWFIT_DB_PATH", str(db))
    monkeypatch.setenv("GROWFIT_STAGING_MARKER", str(marker))
    with pytest.raises(RuntimeError, match="outside the Git repository"):
        validate_staging_database(db, marker, repo_root=repo)


def test_staging_opens_database_read_only(tmp_path, monkeypatch):
    db, marker, repo = setup_staging(tmp_path, monkeypatch)
    before = db.stat().st_mtime_ns
    validate_staging_database(db, marker, repo_root=repo)
    assert db.stat().st_mtime_ns == before


def test_staging_rejects_schema_mismatch(tmp_path, monkeypatch):
    db, marker, repo = setup_staging(tmp_path, monkeypatch)
    with sqlite3.connect(db) as con:
        con.execute("PRAGMA user_version=1")
    with pytest.raises(RuntimeError, match="schema mismatch"):
        validate_staging_database(db, marker, repo_root=repo)
