import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest
from starlette.requests import Request
from fastapi.testclient import TestClient
from app import create_app
from auth import external_host, external_scheme, same_browser_origin
from proxy_policy import client_ip, trusted_proxy_peer, trusted_proxy_networks


@pytest.fixture(autouse=True)
def clear_proxy_environment(monkeypatch):
    for name in ("GROWFIT_TRUSTED_PROXY_IPS", "GROWFIT_TRUST_PROXY_HEADERS",
                 "CODESPACES", "CODESPACE_NAME", "GROWFIT_PORT",
                 "GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN"):
        monkeypatch.delenv(name, raising=False)


def request(peer, headers=(), scheme="http"):
    return Request({"type": "http", "method": "POST", "scheme": scheme,
                    "path": "/", "server": ("local", 8010), "client": (peer, 12345),
                    "headers": [(k.lower().encode(), v.encode()) for k,v in headers]})


def test_untrusted_peer_cannot_change_host_scheme_or_rate_limit_ip(monkeypatch):
    monkeypatch.setenv("GROWFIT_TRUSTED_PROXY_IPS", "127.0.0.1")
    r = request("192.0.2.20", [("host", "local:8010"), ("origin", "https://example.test"),
        ("x-forwarded-host", "example.test"), ("x-forwarded-proto", "https"),
        ("x-forwarded-for", "198.51.100.4")])
    assert external_host(r) == "local:8010"
    assert external_scheme(r) == "http"
    assert client_ip(r) == "192.0.2.20"
    assert not same_browser_origin(r)


@pytest.mark.parametrize("value", ["*", "0.0.0.0/0", "::/0", "127.0.0.1,invalid",
                                  "10.0.0.1/24", ""])
def test_invalid_or_empty_configuration_fails_closed(monkeypatch, value):
    monkeypatch.setenv("GROWFIT_TRUSTED_PROXY_IPS", value)
    monkeypatch.setenv("CODESPACES", "true")
    assert trusted_proxy_networks() == ()
    assert not trusted_proxy_peer(request("127.0.0.1"))


def test_legacy_flag_trusts_only_loopback(monkeypatch):
    monkeypatch.setenv("GROWFIT_TRUST_PROXY_HEADERS", "true")
    assert trusted_proxy_peer(request("127.0.0.1"))
    assert not trusted_proxy_peer(request("192.0.2.1"))


def test_trusted_proxy_accepts_single_host_proto_and_nearest_untrusted_ip(monkeypatch):
    monkeypatch.setenv("GROWFIT_TRUSTED_PROXY_IPS", "10.0.0.0/24,::1")
    r = request("10.0.0.2", [("host", "local:8010"), ("origin", "https://public.example"),
        ("x-forwarded-host", "public.example"), ("x-forwarded-proto", "https"),
        ("x-forwarded-for", "198.51.100.7, 192.0.2.8, 10.0.0.3")])
    assert external_host(r) == "public.example"
    assert external_scheme(r) == "https"
    assert client_ip(r) == "192.0.2.8"
    assert same_browser_origin(r)
    assert trusted_proxy_peer(request("::1"))


def test_ambiguous_and_invalid_forwarded_values_are_ignored(monkeypatch):
    monkeypatch.setenv("GROWFIT_TRUSTED_PROXY_IPS", "127.0.0.1")
    r = request("127.0.0.1", [("host", "local:8010"),
        ("x-forwarded-host", "public.example"), ("x-forwarded-host", "other.example"),
        ("x-forwarded-proto", "https,http"), ("x-forwarded-for", "invalid, 192.0.2.8")])
    assert external_host(r) == "local:8010"
    assert external_scheme(r) == "http"
    assert client_ip(r) == "127.0.0.1"


def test_codespaces_rewritten_origin_requires_trusted_peer(monkeypatch):
    monkeypatch.setenv("CODESPACE_NAME", "growfit-test")
    monkeypatch.setenv("GROWFIT_TRUSTED_PROXY_IPS", "127.0.0.1")
    headers = [("host", "growfit-test-8010.app.github.dev"),
               ("origin", "http://localhost:8010"), ("sec-fetch-site", "same-origin")]
    assert not same_browser_origin(request("192.0.2.20", headers))
    assert same_browser_origin(request("127.0.0.1", headers))


def test_admin_rate_limit_cannot_be_bypassed_by_untrusted_forwarding(tmp_path, monkeypatch):
    monkeypatch.setenv("GROWFIT_TRUSTED_PROXY_IPS", "127.0.0.1")
    with TestClient(create_app(tmp_path/"admin-proxy.sqlite"), client=("192.0.2.20", 50000)) as c:
        for i in range(10):
            result = c.post("/api/v1/admin/login",
                            headers={"X-Forwarded-For": f"198.51.100.{i+1}"},
                            json={"email": "missing@example.test", "password": "wrong"})
            assert result.status_code == 401
        result = c.post("/api/v1/admin/login",
                        headers={"X-Forwarded-For": "198.51.100.99"},
                        json={"email": "missing@example.test", "password": "wrong"})
        assert result.status_code == 429
