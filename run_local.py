"""Run GrowFit locally on the first available loopback port (8010–8020)."""
import argparse
import errno
import os
from pathlib import Path
import socket
import sys
import threading
import webbrowser
import uvicorn

ROOT = Path(__file__).resolve().parent


def reserve_port(preferred):
    for port in range(preferred, min(preferred + 11, 65536)):
        listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        try:
            if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
                listener.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            listener.bind(("127.0.0.1", port))
            listener.listen(128)
            return listener, port
        except OSError as exc:
            listener.close()
            if exc.errno not in (errno.EADDRINUSE, errno.EACCES, 10048, 10013) and getattr(exc, "winerror", None) not in (10048, 10013):
                raise
            print(f"Port {port} unavailable; trying next port.", flush=True)
    raise RuntimeError("No free port in the selected range. Close unused servers or choose --port.")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--port", type=int, default=8010)
    parser.add_argument("--host", default="127.0.0.1", help="Bind address; use 0.0.0.0 in containers/Codespaces.")
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("port must be between 1 and 65535")
    backend = ROOT / "backend"
    os.chdir(backend)
    sys.path.insert(0, str(backend))
    try:
        listener, port = reserve_port(args.port)
    except (OSError, RuntimeError) as exc:
        print(f"GrowFit cannot reserve a local port: {exc}", file=sys.stderr)
        return 1
    display_host = "127.0.0.1" if args.host in ("0.0.0.0", "::") else args.host
    url = f"http://{display_host}:{port}"
    if port != args.port:
        print("Using a different browser origin. Local browser-only data from the old port is not automatically transferred.", flush=True)
    # Forwarded headers (X-Forwarded-For etc.) are honoured only from trusted proxies.
    # Default: loopback only. Behind a real reverse proxy set GROWFIT_TRUSTED_PROXIES
    # to its IP(s), comma separated. Never use "*": clients could spoof their IP
    # and bypass IP-based rate limits.
    trusted_proxies = os.environ.get("GROWFIT_TRUSTED_PROXIES", "127.0.0.1").strip() or "127.0.0.1"
    server = uvicorn.Server(uvicorn.Config("app:app", host=args.host, port=port, proxy_headers=True, forwarded_allow_ips=trusted_proxies))
    done = threading.Event()

    def open_when_ready():
        while not done.wait(0.2):
            if server.started:
                print("GrowFit is ready: " + url, flush=True)
                if not args.no_browser:
                    try:
                        webbrowser.open(url)
                    except Exception as exc:
                        print("Open the URL manually:", exc, flush=True)
                return

    threading.Thread(target=open_when_ready, daemon=True).start()
    try:
        server.run(sockets=[listener])
    finally:
        done.set()
        listener.close()
    return 0 if server.started else 1

if __name__ == "__main__":
    raise SystemExit(main())
