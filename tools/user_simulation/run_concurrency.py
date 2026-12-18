"""Concurrent 100-identity API smoke test for an explicitly allowlisted Staging origin."""
import argparse, asyncio, html, json, os, re, time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit
import httpx

ROOT = Path(__file__).resolve().parents[2]

def target_url(value):
    if os.environ.get("GROWFIT_ENV") != "staging":
        raise SystemExit("REFUSED: GROWFIT_ENV must be staging")
    p = urlsplit(value)
    allowed = {x.strip().lower() for x in os.environ.get("GROWFIT_SIM_ALLOWED_HOSTS", "").split(",") if x.strip()}
    if p.scheme != "https" or not p.hostname or p.username or p.password or p.port not in (None, 443) or p.hostname.lower() not in allowed or p.path not in ("", "/") or p.query or p.fragment:
        raise SystemExit("REFUSED: target must be an exact allowlisted HTTPS Staging origin")
    if p.hostname.lower() in ("localhost", "127.0.0.1", "::1") or re.search(r"(^|\.)prod(uction)?($|\.)", p.hostname.lower()):
        raise SystemExit("REFUSED: Production and loopback targets are blocked")
    return p.geturl().rstrip("/")

async def run(args):
    base = target_url(args.base_url)
    secrets_path = Path(os.environ["GROWFIT_SIM_SECRETS"]).expanduser().resolve()
    session_file = secrets_path.with_name("sessions.private.json")
    if not session_file.is_file():
        raise SystemExit("Run issue_sessions.py on the Staging host first")
    sessions = json.loads(session_file.read_text(encoding="utf-8")).get("sessions", [])
    if len(sessions) != 100 or args.users != 100:
        raise SystemExit("This initial profile requires exactly 100 sessions")
    results = []
    timeout = httpx.Timeout(20, connect=10)
    async with httpx.AsyncClient(timeout=timeout, limits=httpx.Limits(max_connections=120)) as client:
        async def one(item):
            admin = item["role"] == "admin"
            path = "/api/v1/admin/me" if admin else "/api/v1/auth/me"
            started = time.perf_counter()
            try:
                response = await client.get(base + path, headers={"Authorization": "Bearer " + item["token"]})
                body = response.json() if "json" in response.headers.get("content-type", "") else {}
                observed = "admin" if admin and response.status_code == 200 else body.get("role")
                passed = response.status_code == 200 and (admin or observed == item["role"])
                results.append({"email": item["email"], "role": item["role"], "http_status": response.status_code,
                                "observed_role": observed, "status": "PASS" if passed else "FAIL",
                                "duration_ms": round((time.perf_counter()-started)*1000, 2),
                                "error": "" if passed else str(body)[:400]})
            except Exception as exc:
                results.append({"email": item["email"], "role": item["role"], "http_status": None,
                                "observed_role": None, "status": "FAIL",
                                "duration_ms": round((time.perf_counter()-started)*1000, 2), "error": str(exc)[:400]})
        async def logout(item):
            path = "/api/v1/admin/logout" if item["role"] == "admin" else "/api/v1/auth/logout"
            try:
                response = await client.post(base+path, headers={"Authorization": "Bearer "+item["token"]})
                return {"email": item["email"], "status": "PASS" if response.status_code == 200 else "WARN", "http_status": response.status_code}
            except Exception as exc:
                return {"email": item["email"], "status": "FAIL", "error": str(exc)[:300]}
        started = time.perf_counter()
        try:
            await asyncio.gather(*(one(item) for item in sessions))
        finally:
            # Always attempt revocation, including when the run is interrupted
            # or a future request implementation raises unexpectedly.
            cleanup = await asyncio.gather(*(logout(item) for item in sessions))
        elapsed = round(time.perf_counter()-started, 3)
    passed = sum(x["status"] == "PASS" for x in results)
    failed = len(results)-passed
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    report = {"product":"GrowFit User Simulation","run_id":stamp,"target":"allowlisted Staging",
              "profile":{"students":70,"coaches":28,"admins":2,"concurrent_users":100},
              "summary":{"total":100,"passed":passed,"failed":failed,"duration_seconds":elapsed,
                         "requests_per_second":round(100/elapsed,2) if elapsed else None},
              "results":sorted(results,key=lambda x:x["email"]),
              "session_cleanup":{"total":len(cleanup),"failed":sum(x["status"]!="PASS" for x in cleanup),"results":cleanup}}
    out = ROOT/"qa-reports"/"user-simulation"
    out.mkdir(parents=True, exist_ok=True)
    data = json.dumps(report, ensure_ascii=False, indent=2)
    (out/f"run-{stamp}.json").write_text(data,encoding="utf-8")
    (out/"latest.json").write_text(data,encoding="utf-8")
    rows = []
    for item in report["results"]:
        cells = (item["email"], item["role"], str(item["http_status"]), str(item["duration_ms"]) + " ms", item["status"], item["error"])
        rows.append("<tr>" + "".join("<td>" + html.escape(value) + "</td>" for value in cells) + "</tr>")
    page = ("<!doctype html><html lang='en'><meta charset='utf-8'><title>GrowFit User Simulation</title>"
            "<style>body{font:14px system-ui;margin:24px;background:#111;color:#eee}table{border-collapse:collapse;width:100%}td,th{padding:8px;border-bottom:1px solid #444;text-align:left}</style>"
            "<h1>GrowFit User Simulation</h1><p>Staging · 70 students · 28 coaches · 2 admins · 100 concurrent identities</p>"
            + "<h2>" + str(passed) + "/100 PASS · " + str(failed) + " FAIL · " + str(elapsed) + "s</h2>"
            + "<table><tr><th>Email</th><th>Role</th><th>HTTP</th><th>Latency</th><th>Result</th><th>Error</th></tr>"
            + "".join(rows) + "</table></html>")
    (out/f"run-{stamp}.html").write_text(page,encoding="utf-8")
    (out/"latest.html").write_text(page,encoding="utf-8")
    session_file.unlink(missing_ok=True)
    print(f"GUS: {passed}/100 PASS, {failed} FAIL; {elapsed}s")
    print(f"Reports: {out/'latest.html'} and {out/'latest.json'}")
    print(f"Logout failures: {report['session_cleanup']['failed']}")
    return 0 if failed == 0 and report["session_cleanup"]["failed"] == 0 else 1

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--base-url",required=True)
    parser.add_argument("--users",type=int,default=100)
    return asyncio.run(run(parser.parse_args()))

if __name__ == "__main__":
    raise SystemExit(main())
