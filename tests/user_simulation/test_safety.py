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
