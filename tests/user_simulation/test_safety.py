import pytest
from tools.user_simulation.run_concurrency import target_url

def test_requires_explicit_staging(monkeypatch):
    monkeypatch.delenv("GROWFIT_ENV", raising=False)
    monkeypatch.setenv("GROWFIT_SIM_ALLOWED_HOSTS", "qa.staging.growfit.test")
    with pytest.raises(SystemExit, match="GROWFIT_ENV"):
        target_url("https://qa.staging.growfit.test")

def test_requires_exact_host_allowlist(monkeypatch):
    monkeypatch.setenv("GROWFIT_ENV", "staging")
    monkeypatch.setenv("GROWFIT_SIM_ALLOWED_HOSTS", "other.staging.growfit.test")
    with pytest.raises(SystemExit, match="allowlisted"):
        target_url("https://qa.staging.growfit.test")

def test_rejects_http_even_when_host_is_allowlisted(monkeypatch):
    monkeypatch.setenv("GROWFIT_ENV", "staging")
    monkeypatch.setenv("GROWFIT_SIM_ALLOWED_HOSTS", "qa.staging.growfit.test")
    with pytest.raises(SystemExit, match="HTTPS"):
        target_url("http://qa.staging.growfit.test")

def test_rejects_production_host_even_when_allowlisted(monkeypatch):
    monkeypatch.setenv("GROWFIT_ENV", "staging")
    monkeypatch.setenv("GROWFIT_SIM_ALLOWED_HOSTS", "prod.growfit.test")
    with pytest.raises(SystemExit, match="Production"):
        target_url("https://prod.growfit.test")

def test_accepts_exact_staging_origin(monkeypatch):
    monkeypatch.setenv("GROWFIT_ENV", "staging")
    monkeypatch.setenv("GROWFIT_SIM_ALLOWED_HOSTS", "qa.staging.growfit.test")
    assert target_url("https://qa.staging.growfit.test/") == "https://qa.staging.growfit.test"


def test_rejects_relative_database_path(monkeypatch, tmp_path):
    from tools.user_simulation.seed_accounts import require_staging
    marker = tmp_path / ".growfit-staging-marker"
    marker.write_text("GROWFIT_STAGING_ONLY", encoding="utf-8")
    monkeypatch.setenv("GROWFIT_ENV", "staging")
    monkeypatch.setenv("GROWFIT_DB_PATH", "staging.sqlite3")
    monkeypatch.setenv("GROWFIT_STAGING_MARKER", str(marker))
    monkeypatch.setenv("GROWFIT_SIM_SECRETS", str(tmp_path / "private" / "accounts.json"))
    with pytest.raises(SystemExit, match="absolute"):
        require_staging()


def test_rejects_marker_outside_database_directory(monkeypatch, tmp_path):
    from tools.user_simulation.seed_accounts import require_staging
    staging = tmp_path / "staging"
    staging.mkdir()
    marker_dir = tmp_path / "markers"
    marker_dir.mkdir()
    marker = marker_dir / ".growfit-staging-marker"
    marker.write_text("GROWFIT_STAGING_ONLY", encoding="utf-8")
    monkeypatch.setenv("GROWFIT_ENV", "staging")
    monkeypatch.setenv("GROWFIT_DB_PATH", str(staging / "growfit.sqlite3"))
    monkeypatch.setenv("GROWFIT_STAGING_MARKER", str(marker))
    monkeypatch.setenv("GROWFIT_SIM_SECRETS", str(tmp_path / "private" / "accounts.json"))
    with pytest.raises(SystemExit, match="same directory"):
        require_staging()


def test_accepts_marker_bound_to_database_directory(monkeypatch, tmp_path):
    from tools.user_simulation.seed_accounts import require_staging
    staging = tmp_path / "staging"
    staging.mkdir()
    marker = staging / ".growfit-staging-marker"
    marker.write_text("GROWFIT_STAGING_ONLY", encoding="utf-8")
    secrets = tmp_path / "private" / "accounts.json"
    monkeypatch.setenv("GROWFIT_ENV", "staging")
    monkeypatch.setenv("GROWFIT_DB_PATH", str(staging / "growfit.sqlite3"))
    monkeypatch.setenv("GROWFIT_STAGING_MARKER", str(marker))
    monkeypatch.setenv("GROWFIT_SIM_SECRETS", str(secrets))
    db_path, secrets_path = require_staging()
    assert db_path == (staging / "growfit.sqlite3").resolve()
    assert secrets_path == secrets.resolve()
