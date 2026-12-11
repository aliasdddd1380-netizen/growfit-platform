"""Forwarded-header trust policy. The ASGI client must be the raw TCP peer.

The edge proxy must overwrite X-Forwarded-Host/Proto and append the real peer
to X-Forwarded-For (or replace it). Never use Uvicorn proxy-header rewriting
in front of this policy.
"""
import os
from ipaddress import ip_address, ip_network


def trusted_proxy_networks():
    raw = os.environ.get("GROWFIT_TRUSTED_PROXY_IPS")
    if raw is None:
        # Legacy flags enable only loopback, never all remote peers.
        enabled = any(os.environ.get(flag, "").lower() == "true"
                      for flag in ("CODESPACES", "GROWFIT_TRUST_PROXY_HEADERS"))
        raw = "127.0.0.1,::1" if enabled else ""
    if not raw.strip():
        return ()
    try:
        networks = tuple(ip_network(part.strip(), strict=True) for part in raw.split(","))
        if any(network.prefixlen == 0 for network in networks):
            return ()
        return networks
    except ValueError:
        # Reject the entire malformed configuration, rather than partially trusting it.
        return ()


def _address(value):
    try:
        result = ip_address(value)
        return getattr(result, "ipv4_mapped", None) or result
    except (ValueError, TypeError):
        return None


def _in_networks(address, networks):
    return address is not None and any(
        address.version == network.version and address in network for network in networks
    )


def trusted_proxy_peer(request):
    peer = _address(request.client.host) if request.client else None
    return _in_networks(peer, trusted_proxy_networks())


def trusted_forwarded_value(request, name):
    if not trusted_proxy_peer(request):
        return ""
    values = request.headers.getlist(name)
    # Refuse ambiguous chains, duplicate fields, and malformed delimiters.
    if len(values) != 1:
        return ""
    value = values[0].strip()
    if not value or "," in value or any(ord(c) < 33 or ord(c) == 127 for c in value):
        return ""
    return value


def client_ip(request):
    """For rate limiting, use the nearest untrusted address in a trusted chain."""
    if not request.client:
        return "unknown"
    raw_peer = request.client.host
    peer = _address(raw_peer)
    fallback = str(peer) if peer is not None else raw_peer
    networks = trusted_proxy_networks()
    if not _in_networks(peer, networks):
        return fallback
    fields = request.headers.getlist("x-forwarded-for")
    if len(fields) != 1 or len(fields[0]) > 2048:
        return fallback
    parts = fields[0].split(",")
    if len(parts) > 32:
        return fallback
    addresses = [_address(value.strip()) for value in parts]
    if any(address is None for address in addresses):
        return fallback
    for address in reversed(addresses):
        if not _in_networks(address, networks):
            return str(address)
    return fallback
