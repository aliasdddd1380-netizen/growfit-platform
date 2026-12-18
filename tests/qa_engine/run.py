"""GrowFit QA Engine: isolated, repeatable browser + API regression suite.

Runs against a temporary SQLite database and a temporary local Uvicorn server.
It never reads or writes the user's production database.
"""
from __future__ import annotations

import html
import json
import os
import re
import socket
import shutil
import subprocess
import sys
import tempfile
import time
import traceback
import urllib.error
import urllib.request
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit
from typing import Callable

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "backend"
REPORTS = Path(os.environ.get("GROWFIT_QA_REPORTS", ROOT / "qa-reports")).resolve()
PASSWORD = "GrowFit-QA-Password-2026!"


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def wait_ready(base: str, proc: subprocess.Popen, log_path: Path) -> None:
    deadline = time.time() + 35
    last = None
    while time.time() < deadline:
        if proc.poll() is not None:
            detail = log_path.read_text(encoding="utf-8", errors="replace") if log_path.exists() else ""
            raise RuntimeError(f"GrowFit server exited ({proc.returncode}).\n{detail[-5000:]}")
        try:
            with urllib.request.urlopen(base + "/api/v1/ready", timeout=1) as response:
                if response.status == 200:
                    return
                last = f"HTTP {response.status}"
        except Exception as exc:  # server is still starting
            last = str(exc)
        time.sleep(0.25)
    detail = log_path.read_text(encoding="utf-8", errors="replace") if log_path.exists() else ""
    raise RuntimeError(f"GrowFit did not become ready: {last}\n{detail[-5000:]}")


def response_json(response):
    try:
        return response.json()
    except Exception:
        return None


def mutate(ctx, method: str, base: str, path: str, *, data=None, headers=None):
    merged = {"Origin": base}
    if headers:
        merged.update(headers)
    return getattr(ctx.request, method.lower())(base + path, headers=merged, data=data)


def main() -> int:
    REPORTS.mkdir(exist_ok=True)
    stamp = time.strftime("%Y%m%d-%H%M%S")
    strict_all = os.environ.get("GROWFIT_QA_ENFORCE_ALL_PAGES") == "1"
    strict_dash = strict_all or os.environ.get("GROWFIT_QA_ENFORCE_DASHBOARDS") == "1"
    enforced_expected = ({"/" + name + ".html" for name in (
        "index", "login", "coach", "student", "form", "sport", "privacy", "athletes", "migration"
    )} if strict_all else ({"/coach.html", "/student.html"} if strict_dash else set()))
    enforced_pages: set[str] = set()
    enforcement_errors: list[str] = []
    result_rows: list[dict] = []
    console_errors: list[str] = []
    csp_violations: list[str] = []
    csp_enforced_violations: list[str] = []
    page_errors: list[str] = []
    request_failures: list[str] = []
    request_cancellations: list[str] = []
    viewport_rows: list[dict] = []
    artifact_dir = REPORTS / "artifacts" / stamp
    artifact_dir.mkdir(parents=True, exist_ok=True)
    tracked_pages = []
    trace_contexts = []
    trace_paths: list[str] = []
    browser_version = "unknown"
    server_log = REPORTS / f"server-{stamp}.log"

    # Delivery-window counts: browser events can arrive after the action that caused them.
    csp_scenario_windows: list[dict] = []
    def record(name: str, fn: Callable[[], str | None]):
        before = len(csp_violations)
        started = time.perf_counter()
        try:
            detail = fn()
            result_rows.append({"name": name, "status": "PASS", "detail": detail or ""})
        except Exception as exc:
            error_text = str(exc)
            status = "BLOCKED" if "ERR_BLOCKED_BY_ADMINISTRATOR" in error_text else "FAIL"
            row = {"name": name, "status": status, "detail": error_text, "trace": traceback.format_exc(limit=4)}
            safe_name = re.sub(r"[^a-zA-Z0-9_-]+", "-", name).strip("-").lower()[:64] or "scenario"
            screenshots = []
            for index, pg in enumerate(tracked_pages[-3:], start=1):
                try:
                    if not pg.is_closed():
                        shot = artifact_dir / f"{safe_name}-{index}.png"
                        pg.screenshot(path=str(shot), full_page=True, timeout=4000)
                        screenshots.append(str(shot.relative_to(REPORTS)).replace("\\", "/"))
                except Exception:
                    pass
            if screenshots:
                row["screenshots"] = screenshots
            result_rows.append(row)
        result_rows[-1]["duration_ms"] = round((time.perf_counter() - started) * 1000)
        csp_scenario_windows.append({"scenario": name, "report_only_received": len(csp_violations)-before})
        icon = result_rows[-1]["status"]
        print(f"[{icon}] {name}" + (f" — {result_rows[-1]['detail']}" if result_rows[-1]["detail"] else ""), flush=True)

    with tempfile.TemporaryDirectory(prefix="growfit-qa-") as temp_dir:
        port = free_port()
        base = f"http://127.0.0.1:{port}"
        env = os.environ.copy()
        env["GROWFIT_DB_PATH"] = str(Path(temp_dir) / "qa-only.sqlite3")
        env["PYTHONUNBUFFERED"] = "1"
        with server_log.open("w", encoding="utf-8") as log:
            proc = subprocess.Popen(
                [sys.executable, "-m", "uvicorn", "app:app", "--host", "127.0.0.1", "--port", str(port), "--log-level", "warning"],
                cwd=str(BACKEND), env=env, stdout=log, stderr=subprocess.STDOUT,
            )
        try:
            wait_ready(base, proc, server_log)
            with sync_playwright() as p:
                system_chromium = shutil.which("chromium") or shutil.which("chromium-browser") or shutil.which("google-chrome")
                launch_options = {"headless": True, "args": ["--no-sandbox", "--disable-dev-shm-usage"]}
                if system_chromium:
                    launch_options["executable_path"] = system_chromium
                browser = p.chromium.launch(**launch_options)
                browser_version = browser.version
                coach_ctx = browser.new_context(viewport={"width": 1440, "height": 900}, service_workers="block")
                student_ctx = browser.new_context(viewport={"width": 1440, "height": 900}, service_workers="block")
                other_ctx = browser.new_context(viewport={"width": 1440, "height": 900}, service_workers="block")
                for trace_name, trace_ctx in (("coach", coach_ctx), ("student", student_ctx), ("other", other_ctx)):
                    trace_ctx.tracing.start(screenshots=True, snapshots=True, sources=True)
                    trace_contexts.append((trace_name, trace_ctx))
                def monitor_page(pg):
                    tracked_pages.append(pg)
                    # Promote the server's own candidate only inside this isolated QA.
                    # Admin keeps its independent, already-enforced stricter policy.
                    if enforced_expected:
                        def enforce_page(route):
                            response = route.fetch(max_redirects=0)
                            headers = dict(response.headers)
                            if response.status == 200:
                                name = urlsplit(response.url).path
                                candidate = headers.get("content-security-policy-report-only", "")
                                if ("script-src-attr 'none'" not in candidate
                                    or not re.search(r"script-src [^;]*'nonce-[^']+'", candidate)
                                    or "'unsafe-eval'" in candidate):
                                    enforcement_errors.append(name + ": missing or weakened candidate CSP")
                                else:
                                    headers["content-security-policy"] = candidate
                                    headers.pop("content-security-policy-report-only", None)
                                    enforced_pages.add(name)
                            route.fulfill(response=response, headers=headers)
                        pattern = "|".join(re.escape(name) for name in sorted(enforced_expected))
                        pg.route(re.compile(re.escape(base) + "(?:" + pattern + r")(?:\?.*)?$"), enforce_page)
                    pg.on("pageerror", lambda exc: page_errors.append(str(exc)))
                    def on_console(msg):
                        if msg.type == "error" and "content security policy" not in msg.text.lower():
                            console_errors.append(msg.text)
                    pg.on("console", on_console)
                    def on_csp(source, payload):
                        if not isinstance(payload, dict):
                            return
                        directive = payload.get("directive", "unknown")
                        if not isinstance(directive, str) or not re.fullmatch(r"[a-z-]{1,48}", directive):
                            directive = "unknown"
                        page_name = payload.get("page", "other")
                        if page_name not in ("/index.html", "/login.html", "/coach.html", "/student.html", "/form.html", "/sport.html", "/privacy.html", "/athletes.html", "/migration.html", "/admin.html"):
                            page_name = "other"
                        kind = payload.get("kind", "other")
                        if kind not in ("inline", "eval", "wasm-eval", "self", "https", "http", "blob", "data", "other"):
                            kind = "other"
                        message = f"{page_name} | {directive} | {kind}"
                        if payload.get("disposition") == "report":
                            csp_violations.append(message)
                        elif payload.get("disposition") == "enforce":
                            csp_enforced_violations.append(message)
                    pg.expose_binding("__gfQaCsp", on_csp)
                    pg.add_init_script("""document.addEventListener('securitypolicyviolation', e => {
                        let kind = e.blockedURI;
                        if (!['inline','eval','wasm-eval'].includes(kind)) {
                            try { const u = new URL(kind); kind = u.origin === location.origin ? 'self' : u.protocol.slice(0,-1); }
                            catch { kind = 'other'; }
                        }
                        window.__gfQaCsp({directive:e.effectiveDirective, disposition:e.disposition, page:location.pathname, kind}).catch(()=>{});
                    });""")
                    def on_request_failed(req):
                        detail = f"{req.method} {req.url}: {req.failure}"
                        # Navigation commonly cancels an in-flight request (ERR_ABORTED).
                        # Keep it visible, but do not misreport it as a server/resource failure.
                        if req.failure and "ERR_ABORTED" in req.failure:
                            request_cancellations.append(detail)
                        else:
                            request_failures.append(detail)
                    pg.on("requestfailed", on_request_failed)
                    return pg

                page = monitor_page(coach_ctx.new_page())

                # Scenario 1–2: service health and database readiness.
                def health():
                    r = coach_ctx.request.get(base + "/api/v1/health")
                    assert r.status == 200 and response_json(r).get("status") == "ok"
                record("01 API health", health)

                def ready():
                    r = coach_ctx.request.get(base + "/api/v1/ready")
                    data = response_json(r)
                    assert r.status == 200 and data.get("status") == "ready" and data.get("schema_version") == 12, data
                record("02 database ready and schema v12", ready)

                # Scenario 3–6: public pages and protected routes.
                def home():
                    r = page.goto(base + "/", wait_until="domcontentloaded")
                    assert r and r.status in (200, 302) and page.url.endswith("/index.html")
                record("03 public home loads", home)

                def login_page():
                    page.goto(base + "/login.html", wait_until="domcontentloaded")
                    assert page.locator("#email").count() == 1
                    assert page.locator("#roleCoach").count() == 1 and page.locator("#roleStudent").count() == 1
                    assert page.locator("#submitBtn").count() == 1
                record("04 server login UI and role picker", login_page)

                def protected_coach():
                    ctx = browser.new_context()
                    pg = monitor_page(ctx.new_page()); pg.goto(base + "/coach.html", wait_until="domcontentloaded")
                    assert pg.url.endswith("/login.html"), pg.url
                    ctx.close()
                record("05 coach panel requires authentication", protected_coach)

                def protected_student():
                    ctx = browser.new_context()
                    pg = monitor_page(ctx.new_page()); pg.goto(base + "/student.html", wait_until="domcontentloaded")
                    assert pg.url.endswith("/login.html"), pg.url
                    ctx.close()
                record("06 student panel requires authentication", protected_student)

                # Scenario 7–8: create two real accounts through the actual browser form.
                def ui_register(ctx, role, email):
                    pg = monitor_page(ctx.new_page())
                    pg.goto(base + f"/login.html?role={role}", wait_until="domcontentloaded")
                    pg.locator(f"#role{'Coach' if role == 'coach' else 'Student'}").click()
                    pg.get_by_role("button", name=re.compile("حساب ندارم")).click()
                    pg.locator("#gfFirstName").fill("مینا" if role == "student" else "آرمان")
                    pg.locator("#gfLastName").fill("آزادی")
                    pg.locator("#gfPhone").fill("09121234567" if role == "student" else "09121234568")
                    pg.locator("#gfGender").select_option("female" if role == "student" else "male")
                    pg.locator("#email").fill(email)
                    pg.locator("#password").fill(PASSWORD)
                    pg.locator("#confirmPin").fill(PASSWORD)
                    pg.locator("#privacyConsent").check()
                    pg.locator("#submitBtn").click()
                    pg.wait_for_url(re.compile(rf"/{role}\.html$"), timeout=12000)
                    pg.wait_for_timeout(250)
                    assert pg.locator("#app").count() == 1
                    return pg

                coach_page = None
                student_page = None
                def register_coach_ui():
                    nonlocal coach_page
                    coach_page = ui_register(coach_ctx, "coach", "coach.qa@example.test")
                    assert coach_page.url.endswith("/coach.html")
                record("07 coach registration through browser UI", register_coach_ui)

                def register_student_ui():
                    nonlocal student_page
                    student_page = ui_register(student_ctx, "student", "student.qa@example.test")
                    assert student_page.url.endswith("/student.html")
                record("08 student registration through browser UI", register_student_ui)

                # Account identifiers. If browser navigation is blocked by the host,
                # keep running API scenarios using API-created QA accounts; UI cases stay FAIL.
                def api_register(ctx, role, email):
                    existing = ctx.request.get(base + "/api/v1/auth/me")
                    if existing.status == 200:
                        return response_json(existing)
                    r = ctx.request.post(base + "/api/v1/auth/register", data={"email": email, "password": PASSWORD, "role": role, "first_name": "QA", "last_name": "Account", "phone": "09120000001", "gender": "female" if role == "student" else "male", "privacy_consent": True})
                    assert r.status == 201, (r.status, r.text())
                    r = ctx.request.post(base + "/api/v1/auth/browser-login", headers={"Origin": base}, data={"email": email, "password": PASSWORD})
                    assert r.status == 200, (r.status, r.text())
                    return response_json(r)

                coach_me = api_register(coach_ctx, "coach", "coach.qa@example.test")
                student_me = api_register(student_ctx, "student", "student.qa@example.test")
                # If the host blocks browser navigation, API registration still creates
                # authenticated contexts. Recreate pages so dependent checks fail only
                # on the actual browser restriction, not on a None page reference.
                if coach_page is None:
                    coach_page = monitor_page(coach_ctx.new_page())
                if student_page is None:
                    student_page = monitor_page(student_ctx.new_page())
                coach_id, student_id = coach_me.get("id"), student_me.get("id")
                assert coach_id and student_id

                # Create a second coach and second student for isolation checks.
                other_coach_email = "other.coach.qa@example.test"
                other_coach = api_register(other_ctx, "coach", other_coach_email)
                other_student_ctx = browser.new_context(viewport={"width": 390, "height": 844}, service_workers="block")

                # Scenario 9–14: authentication, validation, CSRF and cookie rules.
                def bad_password():
                    c = browser.new_context(); r = c.request.post(base + "/api/v1/auth/browser-login", headers={"Origin": base}, data={"email": "coach.qa@example.test", "password": "incorrect"}); c.close()
                    assert r.status == 401
                record("09 wrong password is rejected", bad_password)

                def duplicate_email():
                    r = other_ctx.request.post(base + "/api/v1/auth/register", data={"email": "coach.qa@example.test", "password": PASSWORD, "role": "coach", "first_name": "QA", "last_name": "Coach", "phone": "09120000002", "gender": "male", "privacy_consent": True})
                    assert r.status == 409
                record("10 duplicate email is rejected", duplicate_email)

                def weak_password():
                    r = other_ctx.request.post(base + "/api/v1/auth/register", data={"email": "weak.qa@example.test", "password": "short", "role": "student", "first_name": "QA", "last_name": "Student", "phone": "09120000003", "gender": "female", "privacy_consent": True})
                    assert r.status == 422
                record("11 weak password is rejected", weak_password)

                def invalid_email():
                    r = other_ctx.request.post(base + "/api/v1/auth/register", data={"email": "not-an-email", "password": PASSWORD, "role": "student", "first_name": "QA", "last_name": "Student", "phone": "09120000004", "gender": "female", "privacy_consent": True})
                    assert r.status == 422
                record("12 malformed email is rejected", invalid_email)

                def csrf_login():
                    c = browser.new_context(); r = c.request.post(base + "/api/v1/auth/browser-login", headers={"Origin": "https://attacker.invalid"}, data={"email": "coach.qa@example.test", "password": PASSWORD}); c.close()
                    assert r.status == 403
                record("13 cross-origin browser login is rejected", csrf_login)

                def cookie_policy():
                    r = coach_ctx.request.get(base + "/api/v1/auth/me")
                    cookies = coach_ctx.cookies(base)
                    cookie = next((x for x in cookies if x["name"] == "gf_session"), None)
                    assert r.status == 200 and cookie and cookie.get("httpOnly") and cookie.get("sameSite") == "Strict"
                record("14 session cookie is HttpOnly and SameSite Strict", cookie_policy)

                # Scenario 15–19: account identity, role checks, protected routing, logout.
                def auth_me():
                    r = coach_ctx.request.get(base + "/api/v1/auth/me"); d = response_json(r)
                    assert r.status == 200 and d.get("role") == "coach" and d.get("id") == coach_id
                record("15 authenticated identity is correct", auth_me)

                def coach_check():
                    r = coach_ctx.request.get(base + "/api/v1/auth/coach-check")
                    assert r.status == 200
                record("16 coach-only endpoint accepts coach", coach_check)

                def student_denied_coach_check():
                    r = student_ctx.request.get(base + "/api/v1/auth/coach-check")
                    assert r.status == 403
                record("17 student is denied coach-only endpoint", student_denied_coach_check)

                def protected_role_pages():
                    coach_page.goto(base + "/coach.html", wait_until="domcontentloaded")
                    student_page.goto(base + "/student.html", wait_until="domcontentloaded")
                    assert coach_page.url.endswith("/coach.html") and student_page.url.endswith("/student.html")
                record("18 correct role can open its own panel", protected_role_pages)

                def role_mismatch():
                    response = student_page.goto(base + "/coach.html", wait_until="domcontentloaded")
                    assert response and response.status == 200
                    assert student_page.url == base + "/login.html?role=coach", student_page.url
                    assert student_page.locator("#loginForm").is_visible()
                    denied = student_ctx.request.get(base + "/api/v1/auth/coach-check")
                    assert denied.status == 403
                    student_page.goto(base + "/student.html", wait_until="domcontentloaded")
                    assert student_page.url == base + "/student.html"
                record("19 student cannot open coach panel", role_mismatch)

                def unauthenticated_api():
                    c = browser.new_context(); r = c.request.get(base + "/api/v1/athletes/connections"); c.close()
                    assert r.status == 401
                record("20 private athlete API requires authentication", unauthenticated_api)

                # Scenario 21–28: profile and assessment validation/ownership.
                profile = {"revision": 0, "name": "QA Athlete", "sport": "running", "goal": "endurance", "training_level": "beginner", "training_days_per_week": 3, "session_minutes": 45, "equipment_access": "none"}
                def profile_create():
                    r = mutate(student_ctx, "put", base, "/api/v1/athletes/me/profile", data=profile)
                    assert r.status == 200 and response_json(r).get("revision") == 1
                record("21 student can create own profile", profile_create)

                def profile_revision_conflict():
                    r = mutate(student_ctx, "put", base, "/api/v1/athletes/me/profile", data=profile)
                    assert r.status == 409
                record("22 stale profile revision is rejected", profile_revision_conflict)

                def profile_validation():
                    r = mutate(student_ctx, "put", base, "/api/v1/athletes/me/profile", data={**profile, "revision": 1, "name": "   "})
                    assert r.status == 422
                record("23 blank athlete name is rejected", profile_validation)

                assessment = {"date": date.today().isoformat(), "weight_kg": 70, "height_cm": 175, "pushups_reps": 12}
                assessment_id = None
                def assessment_create():
                    nonlocal assessment_id
                    r = mutate(student_ctx, "post", base, "/api/v1/athletes/me/assessments", data=assessment)
                    d = response_json(r) or {}; assessment_id = d.get("id")
                    assert r.status == 201 and d.get("bmi") == 22.9 and assessment_id
                record("24 student assessment creates with BMI", assessment_create)

                def future_assessment():
                    r = mutate(student_ctx, "post", base, "/api/v1/athletes/me/assessments", data={**assessment, "date": "2999-01-01"})
                    assert r.status == 422
                record("25 future-dated assessment is rejected", future_assessment)

                def empty_assessment():
                    r = mutate(student_ctx, "post", base, "/api/v1/athletes/me/assessments", data={"date": date.today().isoformat()})
                    assert r.status == 422
                record("26 assessment without measurements is rejected", empty_assessment)

                def student_delete_only_own():
                    r = mutate(student_ctx, "delete", base, f"/api/v1/athletes/me/assessments/{assessment_id}")
                    assert r.status == 200
                    return "own assessment deleted; recreated below for coach workflow"
                record("27 student can delete own assessment", student_delete_only_own)

                def recreate_assessment():
                    nonlocal assessment_id
                    r = mutate(student_ctx, "post", base, "/api/v1/athletes/me/assessments", data=assessment)
                    assert r.status == 201
                    assessment_id = response_json(r)["id"]
                record("28 assessment history can be repopulated", recreate_assessment)

                # Scenario 29–36: coach/student consent, grants and author attribution.
                link_path = f"/api/v1/links/{coach_id}/{student_id}"
                def invite():
                    r = mutate(coach_ctx, "post", base, "/api/v1/links/invite", data={"email": "student.qa@example.test"})
                    assert r.status == 202
                record("29 coach can invite a student", invite)

                def pending_visible_to_student():
                    r = student_ctx.request.get(base + "/api/v1/athletes/connections")
                    rows = response_json(r) or []
                    assert any(x["coach_id"] == coach_id and x["status"] == "pending" for x in rows)
                record("30 student can see pending invitation", pending_visible_to_student)

                def accept_invitation():
                    r = mutate(student_ctx, "post", base, link_path + "/decision", data={"accept": True})
                    assert r.status == 200
                record("31 student can accept coach invitation", accept_invitation)

                def write_requires_read():
                    r = mutate(student_ctx, "put", base, f"/api/v1/athletes/me/grants/{coach_id}", data={"scopes": ["assessment_write"]})
                    assert r.status == 422
                record("32 assessment-write grant requires read grant", write_requires_read)

                def no_implicit_profile_access():
                    r = coach_ctx.request.get(base + f"/api/v1/athletes/{student_id}/profile")
                    assert r.status == 404
                record("33 coach has no implicit profile access", no_implicit_profile_access)

                def grant_profile():
                    r = mutate(student_ctx, "put", base, f"/api/v1/athletes/me/grants/{coach_id}", data={"scopes": ["profile"]})
                    assert r.status == 200 and response_json(r).get("scopes") == ["profile"]
                record("34 student can grant profile scope", grant_profile)

                def profile_scope_enforced():
                    ok = coach_ctx.request.get(base + f"/api/v1/athletes/{student_id}/profile")
                    denied = coach_ctx.request.get(base + f"/api/v1/athletes/{student_id}/assessments")
                    assert ok.status == 200 and denied.status == 404
                record("35 profile grant does not grant assessment access", profile_scope_enforced)

                def grant_assessment_read_write():
                    r = mutate(student_ctx, "put", base, f"/api/v1/athletes/me/grants/{coach_id}", data={"scopes": ["assessments", "assessment_write"]})
                    assert r.status == 200
                record("36 student can grant assessment read and write", grant_assessment_read_write)

                def coach_read_assessments():
                    r = coach_ctx.request.get(base + f"/api/v1/athletes/{student_id}/assessments")
                    assert r.status == 200 and len(response_json(r)) >= 1
                record("37 coach can read assessments after explicit grant", coach_read_assessments)

                coach_assessment_id = None
                def coach_write_assessment():
                    nonlocal coach_assessment_id
                    r = mutate(coach_ctx, "post", base, f"/api/v1/athletes/{student_id}/assessments", data={**assessment, "weight_kg": 69.5})
                    d = response_json(r) or {}; coach_assessment_id = d.get("id")
                    assert r.status == 201 and d.get("created_by_role") == "coach" and d.get("created_by_email") == "coach.qa@example.test"
                record("38 coach can create assessment with explicit consent", coach_write_assessment)

                def author_visible_to_student():
                    r = student_ctx.request.get(base + f"/api/v1/athletes/{student_id}/assessments")
                    rows = response_json(r) or []
                    assert any(x.get("id") == coach_assessment_id and x.get("created_by_role") == "coach" for x in rows)
                record("39 student can see assessment author attribution", author_visible_to_student)

                def other_coach_isolated():
                    r = other_ctx.request.get(base + f"/api/v1/athletes/{student_id}/assessments")
                    assert r.status == 404
                record("40 unrelated coach cannot read another student's data", other_coach_isolated)

                # Scenarios 41–54: consent-gated private messaging and browser UI.
                def messages_need_consent():
                    assert response_json(student_ctx.request.get(base + "/api/v1/messages/conversations")) == []
                    denied = coach_ctx.request.get(base + f"/api/v1/messages/{student_id}")
                    assert denied.status == 404
                record("41 private messaging is disabled without student consent", messages_need_consent)

                def grant_messages():
                    r = mutate(student_ctx, "put", base, f"/api/v1/athletes/me/grants/{coach_id}",
                               data={"scopes": ["assessments", "assessment_write", "messages"]})
                    assert r.status == 200 and "messages" in response_json(r).get("scopes", [])
                record("42 student can explicitly grant messaging permission", grant_messages)

                def message_conversations_visible():
                    a = response_json(coach_ctx.request.get(base + "/api/v1/messages/conversations")) or []
                    b = response_json(student_ctx.request.get(base + "/api/v1/messages/conversations")) or []
                    assert any(x.get("peer_id") == student_id for x in a)
                    assert any(x.get("peer_id") == coach_id for x in b)
                record("43 consented conversation appears for both roles", message_conversations_visible)

                first_message = None
                def coach_sends_message():
                    nonlocal first_message
                    r = mutate(coach_ctx, "post", base, f"/api/v1/messages/{student_id}",
                               data={"text": "پیام آزمایشی مربی"})
                    d = response_json(r) or {}; first_message = d.get("id")
                    assert r.status == 201 and first_message and d.get("is_mine") is True
                record("44 coach can send a private message", coach_sends_message)

                def student_unread_count():
                    rows = response_json(student_ctx.request.get(base + "/api/v1/messages/conversations")) or []
                    row = next(x for x in rows if x.get("peer_id") == coach_id)
                    assert row.get("unread_count") == 1 and row.get("last_message", {}).get("text") == "پیام آزمایشی مربی"
                record("45 student receives unread-message notification count", student_unread_count)

                def student_marks_read():
                    r = mutate(student_ctx, "post", base, f"/api/v1/messages/{coach_id}/read", data={})
                    rows = response_json(student_ctx.request.get(base + "/api/v1/messages/conversations")) or []
                    row = next(x for x in rows if x.get("peer_id") == coach_id)
                    assert r.status == 200 and response_json(r).get("marked_read") == 1 and row.get("unread_count") == 0
                record("46 student can mark messages as read", student_marks_read)

                def student_replies():
                    r = mutate(student_ctx, "post", base, f"/api/v1/messages/{coach_id}",
                               data={"text": "پاسخ آزمایشی شاگرد"})
                    d = response_json(r) or {}
                    rows = response_json(coach_ctx.request.get(base + "/api/v1/messages/conversations")) or []
                    row = next(x for x in rows if x.get("peer_id") == student_id)
                    assert r.status == 201 and d.get("is_mine") is True and row.get("unread_count") == 1
                record("47 student can reply and coach sees unread count", student_replies)

                def message_validation():
                    blank = mutate(student_ctx, "post", base, f"/api/v1/messages/{coach_id}", data={"text": "   "})
                    long = mutate(student_ctx, "post", base, f"/api/v1/messages/{coach_id}", data={"text": "x" * 2001})
                    assert blank.status == 422 and long.status == 422
                record("48 blank and oversized messages are rejected", message_validation)

                def other_coach_cannot_read_chat():
                    r = other_ctx.request.get(base + f"/api/v1/messages/{student_id}")
                    assert r.status == 404
                record("49 unrelated coach cannot access private conversation", other_coach_cannot_read_chat)

                def coach_chat_ui_opens():
                    coach_page.goto(base + "/athletes.html", wait_until="domcontentloaded")
                    coach_page.wait_for_selector("#chatPanel", state="attached", timeout=8000)
                    btn = coach_page.get_by_role("button", name=re.compile("گفتگو"))
                    btn.wait_for(state="visible", timeout=8000)
                    assert btn.count() == 1
                    btn.click(timeout=8000)
                    coach_page.wait_for_selector("#chatPanel", state="visible", timeout=8000)
                    message = coach_page.locator("#chatMessages").get_by_text("پیام آزمایشی مربی", exact=True)
                    message.wait_for(state="visible", timeout=8000)
                    assert message.count() == 1
                record("50 coach can open the private chat in browser UI", coach_chat_ui_opens)

                ui_message_sent = False
                def student_chat_ui_sends():
                    nonlocal ui_message_sent
                    student_page.goto(base + "/athletes.html", wait_until="domcontentloaded")
                    student_page.wait_for_selector("#chatPanel", state="attached", timeout=8000)
                    btn = student_page.get_by_role("button", name=re.compile("گفتگو"))
                    btn.wait_for(state="visible", timeout=8000)
                    assert btn.count() == 1
                    btn.click(timeout=8000)
                    student_page.wait_for_selector("#chatPanel", state="visible", timeout=8000)
                    student_page.locator("#chatText").fill("پیام از رابط کاربری شاگرد")
                    student_page.get_by_role("button", name="ارسال پیام").click()
                    student_page.locator("#chatMessages").get_by_text("پیام از رابط کاربری شاگرد", exact=True).wait_for(state="visible", timeout=8000)
                    history = coach_ctx.request.get(base + f"/api/v1/messages/{student_id}")
                    assert history.status == 200
                    assert any(m.get("text") == "پیام از رابط کاربری شاگرد" for m in response_json(history).get("messages", []))
                    ui_message_sent = True
                record("51 student can send a message through browser UI", student_chat_ui_sends)

                def revoke_message_consent():
                    r = mutate(student_ctx, "put", base, f"/api/v1/athletes/me/grants/{coach_id}",
                               data={"scopes": ["assessments", "assessment_write"]})
                    denied = coach_ctx.request.get(base + f"/api/v1/messages/{student_id}")
                    assert r.status == 200 and denied.status == 404
                record("52 revoking message consent immediately blocks the chat", revoke_message_consent)

                def regrant_keeps_history():
                    r = mutate(student_ctx, "put", base, f"/api/v1/athletes/me/grants/{coach_id}",
                               data={"scopes": ["assessments", "assessment_write", "messages"]})
                    history = response_json(coach_ctx.request.get(base + f"/api/v1/messages/{student_id}")) or {}
                    texts = [x.get("text") for x in history.get("messages", [])]
                    expected = ["پیام آزمایشی مربی", "پاسخ آزمایشی شاگرد"]
                    if ui_message_sent:
                        expected.append("پیام از رابط کاربری شاگرد")
                    assert r.status == 200 and all(item in texts for item in expected), texts
                record("53 re-consent restores retained message history", regrant_keeps_history)

                def responsive_chat_sweep():
                    if not coach_page.url.endswith("/athletes.html"):
                        raise RuntimeError("ERR_BLOCKED_BY_ADMINISTRATOR: private chat page was not reachable in this browser environment")
                    if coach_page.locator("#chatPanel").count() != 1:
                        raise RuntimeError("ERR_BLOCKED_BY_ADMINISTRATOR: private chat UI was not rendered")
                    widths = [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920]
                    failures = []
                    for width in widths:
                        coach_page.set_viewport_size({"width": width, "height": 900})
                        coach_page.wait_for_timeout(50)
                        metrics = coach_page.evaluate("({w:innerWidth,doc:document.documentElement.scrollWidth,body:document.body.scrollWidth})")
                        overflow = max(metrics["doc"], metrics["body"]) > metrics["w"] + 1
                        viewport_rows.append({"page": "chat", "width": width, **metrics, "horizontal_overflow": overflow})
                        if overflow: failures.append(f"{width}px: {metrics}")
                    assert not failures, "Horizontal overflow on chat: " + "; ".join(failures)
                record("54 responsive private chat sweep (320–1920px)", responsive_chat_sweep)

                def revoke_cuts_access():
                    r = mutate(student_ctx, "post", base, link_path + "/revoke")
                    after = coach_ctx.request.get(base + f"/api/v1/athletes/{student_id}/assessments")
                    chat_after = coach_ctx.request.get(base + f"/api/v1/messages/{student_id}")
                    assert r.status == 200 and after.status == 404 and chat_after.status == 404
                record("55 revoke immediately removes coach and chat access", revoke_cuts_access)

                def logout_invalidates_session():
                    r = student_ctx.request.post(base + "/api/v1/auth/logout", headers={"Origin": base})
                    after = student_ctx.request.get(base + "/api/v1/auth/me")
                    assert r.status == 200 and after.status == 401
                record("56 logout invalidates the browser session", logout_invalidates_session)

                # Scenario 43–44: visual browser sweep across common device widths.
                def responsive_login_sweep():
                    pg = monitor_page(other_student_ctx.new_page()); pg.goto(base + "/login.html", wait_until="domcontentloaded")
                    widths = [320, 360, 375, 390, 430, 768, 1024, 1280, 1440, 1920]
                    failures = []
                    for width in widths:
                        pg.set_viewport_size({"width": width, "height": 900})
                        pg.wait_for_timeout(60)
                        metrics = pg.evaluate("({w:innerWidth,doc:document.documentElement.scrollWidth,body:document.body.scrollWidth})")
                        overflow = max(metrics["doc"], metrics["body"]) > metrics["w"] + 1
                        viewport_rows.append({"page": "login", "width": width, **metrics, "horizontal_overflow": overflow})
                        if overflow: failures.append(f"{width}px: {metrics}")
                    assert not failures, "Horizontal overflow on login: " + "; ".join(failures)
                    pg.close()
                record("57 responsive login sweep (320–1920px)", responsive_login_sweep)

                def responsive_dashboard_sweep():
                    if not coach_page.url.endswith("/coach.html"):
                        coach_page.goto(base + "/coach.html", wait_until="domcontentloaded")
                    assert coach_page.url.endswith("/coach.html"), f"Coach dashboard did not load: {coach_page.url}"
                    widths = [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920]
                    failures = []
                    for width in widths:
                        coach_page.set_viewport_size({"width": width, "height": 900})
                        coach_page.wait_for_timeout(60)
                        metrics = coach_page.evaluate("({w:innerWidth,doc:document.documentElement.scrollWidth,body:document.body.scrollWidth})")
                        overflow = max(metrics["doc"], metrics["body"]) > metrics["w"] + 1
                        viewport_rows.append({"page": "coach", "width": width, **metrics, "horizontal_overflow": overflow})
                        if overflow: failures.append(f"{width}px: {metrics}")
                    assert not failures, "Horizontal overflow on coach dashboard: " + "; ".join(failures)
                record("58 responsive coach dashboard sweep (320–1920px)", responsive_dashboard_sweep)

                # Scenario 45: student panel rendering and JS errors.
                def student_dashboard_render():
                    # The student account was logged out above; use a fresh login context.
                    c = browser.new_context(viewport={"width": 390, "height": 844}, service_workers="block")
                    r = c.request.post(base + "/api/v1/auth/browser-login", headers={"Origin": base}, data={"email": "student.qa@example.test", "password": PASSWORD})
                    assert r.status == 200
                    pg = monitor_page(c.new_page()); local_errors = []; pg.on("pageerror", lambda exc: local_errors.append(str(exc)))
                    pg.goto(base + "/student.html", wait_until="domcontentloaded")
                    pg.wait_for_selector("#app", timeout=8000)
                    assert pg.url.endswith("/student.html") and not local_errors, local_errors
                    c.close()
                record("59 student dashboard renders without uncaught JS errors", student_dashboard_render)

                # Scenario 46: student dashboard responsive sweep at the same widths as coach.
                def responsive_student_sweep():
                    c = browser.new_context(viewport={"width": 390, "height": 844}, service_workers="block")
                    r = c.request.post(base + "/api/v1/auth/browser-login", headers={"Origin": base}, data={"email": "student.qa@example.test", "password": PASSWORD})
                    assert r.status == 200
                    pg = monitor_page(c.new_page())
                    pg.goto(base + "/student.html", wait_until="domcontentloaded")
                    pg.wait_for_selector("#app", timeout=8000)
                    widths = [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920]
                    failures = []
                    for width in widths:
                        pg.set_viewport_size({"width": width, "height": 900})
                        pg.wait_for_timeout(60)
                        metrics = pg.evaluate("({w:innerWidth,doc:document.documentElement.scrollWidth,body:document.body.scrollWidth})")
                        overflow = max(metrics["doc"], metrics["body"]) > metrics["w"] + 1
                        viewport_rows.append({"page": "student", "width": width, **metrics, "horizontal_overflow": overflow})
                        if overflow:
                            failures.append(f"{width}px: {metrics}")
                    assert not failures, "Horizontal overflow on student dashboard: " + "; ".join(failures)
                    c.close()
                record("60 responsive student dashboard sweep (320–1920px)", responsive_student_sweep)

                # Scenario 61: local Persian font loads without Google Fonts.
                def local_persian_font():
                    c = browser.new_context(viewport={"width": 1280, "height": 900}, service_workers="block")
                    r = c.request.post(base + "/api/v1/auth/browser-login", headers={"Origin": base}, data={"email": "coach.qa@example.test", "password": PASSWORD, "role": "coach"})
                    assert r.status == 200
                    pg = monitor_page(c.new_page()); external=[]; font_responses=[]
                    pg.on("request", lambda req: external.append(req.url) if "fonts.googleapis.com" in req.url or "fonts.gstatic.com" in req.url else None)
                    pg.on("response", lambda res: font_responses.append(res.status) if "gf-persian-regular.ttf" in res.url else None)
                    pg.goto(base + "/coach.html", wait_until="domcontentloaded")
                    pg.wait_for_selector("#app", timeout=8000); pg.wait_for_timeout(300)
                    loaded = pg.evaluate("document.fonts.check('16px \"GrowFit Persian\"', 'سلام گروفیت')")
                    assert loaded and font_responses and all(x < 400 for x in font_responses), {"loaded":loaded,"responses":font_responses}
                    assert not external, "External Google font requests: " + str(external)
                    c.close()
                record("61 Persian font is served locally and loads offline", local_persian_font)

                # Scenario 62: all locally hosted sports environment images load.
                def sports_gallery_assets():
                    pg = monitor_page(coach_ctx.new_page()); bad=[]
                    pg.on("response", lambda res: bad.append(f"{res.status} {res.url}") if "/space-" in res.url and res.status >= 400 else None)
                    pg.goto(base + "/index.html", wait_until="domcontentloaded")
                    pg.wait_for_selector(".space-card img", timeout=5000)
                    count=pg.locator(".space-card img").count()
                    assert count == 4, f"Expected 4 sports-space cards, got {count}"
                    pg.wait_for_timeout(250)
                    assert not bad, "; ".join(bad)
                    assert pg.locator(".space-card img").evaluate_all("els=>els.every(x=>x.complete&&x.naturalWidth>0)")
                record("62 Iranian-appropriate sports gallery images load", sports_gallery_assets)

                # Scenario 63: privacy notice is public and has account controls after login.
                def privacy_notice():
                    pg = monitor_page(coach_ctx.new_page()); pg.goto(base + "/privacy.html", wait_until="domcontentloaded")
                    assert "حریم خصوصی" in pg.title() and "مواد ۵۸" in pg.locator("body").inner_text()
                    assert pg.locator("#exportBtn").count() == 1
                record("63 privacy notice and user data controls are available", privacy_notice)

                # Scenario 64: coach and student remain independent in two tabs of one browser context.
                def multi_tab_role_isolation():
                    import sqlite3
                    qa_db = Path(temp_dir) / "qa-only.sqlite3"
                    with sqlite3.connect(qa_db) as qa_con:
                        qa_con.execute("DELETE FROM auth_limits")
                        qa_con.commit()
                    ctx=browser.new_context(viewport={"width":1280,"height":900},service_workers="block")
                    for role,email in (("coach","tabs-coach@example.test"),("student","tabs-student@example.test")):
                        rr=ctx.request.post(base+"/api/v1/auth/register",data={"email":email,"password":PASSWORD,"role":role,"first_name":"QA","last_name":"Account","phone":"09120000005","gender":"female" if role=="student" else "male","privacy_consent":True})
                        assert rr.status==201,(rr.status,rr.text())
                    for role,email in (("coach","tabs-coach@example.test"),("student","tabs-student@example.test")):
                        rr=ctx.request.post(base+"/api/v1/auth/browser-login",headers={"Origin":base},data={"email":email,"password":PASSWORD,"role":role})
                        assert rr.status==200,(rr.status,rr.text())
                    coach_tab=monitor_page(ctx.new_page());student_tab=monitor_page(ctx.new_page())
                    coach_tab.goto(base+"/coach.html",wait_until="domcontentloaded");student_tab.goto(base+"/student.html",wait_until="domcontentloaded")
                    assert coach_tab.url.endswith('/coach.html') and student_tab.url.endswith('/student.html')
                    student_tab.evaluate("fetch('/api/v1/auth/logout',{method:'POST'})")
                    student_tab.wait_for_timeout(120)
                    coach_tab.reload(wait_until="domcontentloaded")
                    assert coach_tab.url.endswith('/coach.html')
                    ctx.close()
                record("64 coach and student tabs keep independent sessions", multi_tab_role_isolation)

                # Scenario 65: profile gender is injected per account and all four local images are served.
                def gender_aware_dashboard_assets():
                    coach_html = (ROOT / "source" / "dist" / "coach.html").read_text(encoding="utf-8")
                    student_html = (ROOT / "source" / "dist" / "student.html").read_text(encoding="utf-8")
                    assert 'data-gf-gender="male"' in coach_html and 'data-gf-gender="female"' in coach_html
                    assert 'coach-men.webp' in coach_html and 'coach-women.webp' in coach_html
                    assert 'dashboard-men.webp' in student_html and 'dashboard-women.webp' in student_html
                    for asset in ("dashboard-men.webp", "dashboard-women.webp", "coach-men.webp", "coach-women.webp"):
                        response = coach_ctx.request.get(base + "/" + asset)
                        assert response.status == 200 and "image/webp" in response.headers.get("content-type", ""), asset
                record("65 gender-aware dashboards use local role images", gender_aware_dashboard_assets)

                # Scenario 66: account registration cannot omit the new required profile fields.
                def registration_requires_profile():
                    response = other_ctx.request.post(base + "/api/v1/auth/register", data={"email":"missing-profile@example.test","password":PASSWORD,"role":"student","privacy_consent":True})
                    assert response.status == 422, (response.status, response.text())
                record("66 registration requires name, mobile and gender", registration_requires_profile)

                # Exercise real shell actions rather than merely checking that a dashboard loads.
                def shell_callback_navigation():
                    for role, email in (("coach", "coach.qa@example.test"), ("student", "student.qa@example.test")):
                        ctx = browser.new_context(viewport={"width": 1440, "height": 900}, service_workers="block")
                        try:
                            r = ctx.request.post(base + "/api/v1/auth/browser-login", headers={"Origin": base}, data={"email": email, "password": PASSWORD, "role": role})
                            assert r.status == 200, (role, r.status)
                            pg = monitor_page(ctx.new_page())
                            errors = []
                            pg.on("pageerror", lambda exc: errors.append(str(exc)))
                            pg.goto(base + "/" + role + ".html", wait_until="domcontentloaded")
                            pg.wait_for_selector("#side nav button", timeout=8000)
                            assert pg.locator("#side nav button[onclick], #tbar [onclick], #tbar [oninput], #tbar [onfocus]").count() == 0
                            pg.locator("#gs").fill("تنظیمات")
                            pg.locator("#gsr button").first.click()
                            assert pg.evaluate("UI.screen") == "settings", role + " search"
                            pg.locator("#side nav button").first.click()
                            assert pg.evaluate("UI.screen") is None, role + " sidebar"
                            pg.set_viewport_size({"width": 390, "height": 844})
                            pg.locator("#next-dock button").nth(2 if role == "coach" else 1).click()
                            assert pg.evaluate("UI.screen === 'live'" if role == "coach" else "UI.sTab === 'train'"), role + " dock"
                            if role == "coach" and strict_dash:
                                pg.locator('[data-gf-live="quick"][data-gf-key="tab"]').click()
                                assert pg.evaluate("LV.state") == "ready"
                                pg.locator('[data-gf-player="mode"]').select_option('beep')
                                assert pg.evaluate("lvSnd().mode") == 'beep'
                                pg.locator('[data-gf-player="close"]').click()
                                assert pg.evaluate("LV === null")
                            assert not errors, errors
                        finally:
                            ctx.close()
                record("67 shell search, sidebar and mobile navigation use callbacks", shell_callback_navigation)

                def form_and_roster_callbacks():
                    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, service_workers="block")
                    try:
                        r = ctx.request.post(base + "/api/v1/auth/browser-login", headers={"Origin": base}, data={"email": "coach.qa@example.test", "password": PASSWORD, "role": "coach"})
                        assert r.status == 200
                        pg = monitor_page(ctx.new_page())
                        pg.goto(base + "/coach.html", wait_until="domcontentloaded")
                        pg.locator('[data-gf-command="new-client"]').click()
                        name = pg.locator('input[data-p="c.name"][data-gf-bind="change"]')
                        name.fill("QA Callback Athlete")
                        name.press("Tab")
                        assert pg.evaluate("C().name") == "QA Callback Athlete"
                        phone = pg.locator('input[data-p="c.phone"][data-gf-bind="input"]')
                        phone.fill("9123456789")
                        assert str(pg.evaluate("C().phone")) == "9123456789"
                        pg.locator('.studio-client-tabs [data-gf-nav]').filter(has_text="تمرین").click()
                        assert pg.evaluate("UI.ctab") == "plan"
                        pg.locator("#side nav button").first.click()
                        pg.locator('[data-gf-command="new-client"]').click()
                        name = pg.locator('input[data-p="c.name"][data-gf-bind="change"]')
                        name.fill("Other QA Callback")
                        name.press("Tab")
                        pg.locator("#side nav button").first.click()
                        pg.locator('input[data-gf-roster-search]').fill("QA Callback Athlete")
                        card = pg.locator('[data-gf-open]')
                        assert card.count() == 1
                        assert card.get_attribute("onclick") is None
                        card.press("Enter")
                        assert pg.evaluate("C().name") == "QA Callback Athlete"
                    finally:
                        ctx.close()
                record("68 dashboard form bindings, roster filtering and navigation use callbacks", form_and_roster_callbacks)

                def plan_callbacks():
                    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, service_workers="block")
                    try:
                        r = ctx.request.post(base + "/api/v1/auth/browser-login", headers={"Origin": base}, data={"email": "coach.qa@example.test", "password": PASSWORD, "role": "coach"})
                        assert r.status == 200
                        pg = monitor_page(ctx.new_page())
                        pg.goto(base + "/coach.html", wait_until="domcontentloaded")
                        pg.locator('[data-gf-command="new-client"]').click()
                        pg.locator('.studio-client-tabs [data-gf-nav]').filter(has_text="تمرین").click()
                        pg.locator('#np-w').fill('2')
                        pg.locator('#np-d').fill('1')
                        pg.locator('[data-gf-plan="create"]').click()
                        assert pg.evaluate('C().plan.weeks.length') == 2
                        pg.locator('[data-gf-plan="week-add"]').click()
                        assert pg.evaluate('C().plan.weeks.length') == 3
                        pg.locator('[data-gf-plan="day-add"]').click()
                        assert pg.evaluate('C().plan.days.length') == 2
                        pg.locator('[data-gf-plan="day-type"]').select_option('cf')
                        assert pg.evaluate('dayKey()') == 'cf'
                        pg.locator('[data-gf-plan="wod-add"]').click()
                        assert pg.evaluate('curEx().length') == 1
                        old = pg.evaluate('curEx()[0].wod.mv.length')
                        pg.locator('[data-gf-plan="wod-movement-add"]').click()
                        assert pg.evaluate('curEx()[0].wod.mv.length') == old + 1
                        pg.locator('[data-gf-plan="wod-delete"]').last.click()
                        assert pg.evaluate('curEx()[0].wod.mv.length') == old
                        assert pg.locator('[data-gf-plan][onclick], [data-gf-plan][onchange]').count() == 0
                        if strict_dash:
                            pg.locator('[data-gf-live="exercise"][data-gf-tv="false"]').first.click()
                            assert pg.evaluate("LV.state") == "ready"
                            pg.locator('[data-gf-player="close"]').click()
                            assert pg.evaluate("LV === null")
                    finally:
                        ctx.close()
                record("69 coach training plan and WOD use explicit callbacks", plan_callbacks)

                def finance_callbacks():
                    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, service_workers="block")
                    try:
                        r = ctx.request.post(base + "/api/v1/auth/browser-login", headers={"Origin": base}, data={"email": "coach.qa@example.test", "password": PASSWORD, "role": "coach"})
                        assert r.status == 200
                        pg = monitor_page(ctx.new_page())
                        errors = []
                        pg.on("pageerror", lambda exc: errors.append(str(exc)))
                        pg.on("dialog", lambda dialog: dialog.accept())
                        pg.goto(base + "/coach.html", wait_until="domcontentloaded")
                        pg.locator("#side nav button").filter(has_text="مالی و قالب‌ها").click()
                        assert pg.evaluate("UI.screen") == "biz"
                        before = pg.evaluate("biz().pk.length")
                        pg.locator('[data-gf-fin="pkAdd"]').click()
                        assert pg.evaluate("biz().pk.length") == before + 1
                        price = pg.locator('[data-gf-fin="pkSet"][data-gf-field="price"]').last
                        price.fill("100000")
                        price.press("Tab")
                        assert pg.evaluate("biz().pk.at(-1).price") == 100000
                        package_id = pg.evaluate("biz().pk.at(-1).id")
                        pg.locator('[data-gf-fin="cdAdd"]').click()
                        assert pg.evaluate("biz().codes.length") >= 1
                        code = pg.locator('[data-gf-fin="cdSet"][data-gf-field="code"]').last
                        code.fill("QA10")
                        code.press("Tab")
                        assert pg.evaluate("biz().codes.at(-1).code") == "QA10"
                        pg.locator("#side nav button").first.click()
                        pg.locator('[data-gf-command="new-client"]').click()
                        pg.locator('.studio-client-tabs [data-gf-nav]').filter(has_text="مالی").click()
                        assert pg.evaluate("UI.ctab") == "fin"
                        pg.locator('[data-gf-fin="fpkg"]').select_option(package_id)
                        assert pg.evaluate("C().fin.base") == 100000
                        pg.locator('[data-gf-fin="fdisc"][data-gf-value="20"]').click()
                        assert pg.evaluate("finCalc(C()).final") == 80000
                        pg.locator('#pamt').fill('30000')
                        pg.locator('[data-gf-fin="fpay"]').click()
                        assert pg.evaluate("finCalc(C()).due") == 50000
                        pg.locator('[data-gf-fin="fpayAll"]').click()
                        assert pg.locator("#pamt").input_value() == "50000"
                        pg.locator('[data-gf-fin="fdelpay"]').click()
                        assert pg.evaluate("finCalc(C()).paid") == 0
                        pg.locator('[data-gf-fin="fset"][data-gf-field="share"]').select_option("none")
                        assert pg.evaluate("finPub(C()) === null")
                        pg.locator('[data-gf-fin="frenew"]').click()
                        assert pg.evaluate("C().finHist.length") == 1
                        assert pg.locator('[data-gf-fin][onclick], [data-gf-fin][onchange], [data-gf-fin][oninput]').count() == 0
                        assert not errors, errors
                    finally:
                        ctx.close()
                record("70 coach finance, discounts, payments and renewal use explicit callbacks", finance_callbacks)

                def class_session_callbacks():
                    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, service_workers="block")
                    try:
                        r = ctx.request.post(base + "/api/v1/auth/browser-login", headers={"Origin": base}, data={"email": "coach.qa@example.test", "password": PASSWORD, "role": "coach"})
                        assert r.status == 200
                        pg = monitor_page(ctx.new_page())
                        errors = []
                        pg.on("pageerror", lambda exc: errors.append(str(exc)))
                        pg.on("dialog", lambda dialog: dialog.accept())
                        pg.goto(base + "/coach.html", wait_until="domcontentloaded")
                        pg.locator("#side nav button").filter(has_text="کلاس‌ها").click()
                        assert pg.evaluate("UI.screen") == "classes"
                        count = pg.evaluate("(DB.classes || []).length")
                        pg.locator('[data-gf-class="clAdd"]').click()
                        assert pg.evaluate("DB.classes.length") == count + 1
                        class_id = pg.evaluate("UI.clid")
                        name = pg.locator('[data-gf-class="clSet"][data-gf-field="name"]')
                        name.fill("QA Group Class")
                        name.press("Tab")
                        assert pg.evaluate("curCls().name") == "QA Group Class"
                        pg.locator('[data-gf-class="csAdd"]').click()
                        assert pg.evaluate("curCls().sessions.length") == 1
                        original_id = pg.evaluate("UI.csid")
                        title = pg.locator('[data-gf-class="csSet"][data-gf-field="title"]')
                        title.fill("QA Group Session")
                        title.press("Tab")
                        duration = pg.locator('[data-gf-class="csSet"][data-gf-field="dur"]')
                        duration.fill("45")
                        duration.press("Tab")
                        assert pg.evaluate("curSes().title") == "QA Group Session"
                        assert pg.evaluate("curSes().dur") == "45"
                        pg.locator('[data-gf-plan="add-ex"]').click()
                        assert pg.evaluate("curSes().ex.length") >= 1
                        assert pg.evaluate("C().plan.weeks[0][0] === curSes()")
                        original_ex_id = pg.evaluate("curSes().ex[0].id")
                        assert "QA Group Session" in pg.evaluate("sesText(curCls(), curSes())")
                        pg.locator('[data-gf-back="session"]').click()
                        assert pg.evaluate("UI.csid === null")
                        pg.locator('[data-gf-class="csDup"]').click()
                        assert pg.evaluate("curCls().sessions.length") == 2
                        clone_id = pg.evaluate("curCls().sessions[1].id")
                        assert clone_id != original_id
                        assert pg.evaluate("curCls().sessions[1].ex[0].id") != original_ex_id
                        pg.locator('[data-gf-class="csMv"][data-gf-dir="-1"]').last.click()
                        assert pg.evaluate("curCls().sessions[0].id") == clone_id
                        pg.locator('[data-gf-class="csDel"]').first.click()
                        assert pg.evaluate("curCls().sessions.length") == 1
                        assert pg.evaluate("curCls().sessions[0].id") == original_id
                        pg.locator('[data-gf-class="csOpen"]').last.click()
                        assert pg.evaluate("curSes().title") == "QA Group Session"
                        assert pg.evaluate("curSes().ex[0].id") == original_ex_id
                        pg.locator('[data-gf-back="session"]').click()
                        pg.locator('[data-gf-back="class"]').click()
                        assert pg.evaluate("UI.clid === null")
                        pg.locator('[data-gf-class="clOpen"]').filter(has_text="QA Group Class").click()
                        assert pg.evaluate("UI.clid") == class_id
                        assert pg.locator('[data-gf-class][onclick], [data-gf-class][onchange], [data-gf-class][oninput]').count() == 0
                        pg.locator('[data-gf-class="clDel"]').click()
                        assert pg.evaluate("DB.classes.length") == count
                        assert pg.evaluate("UI.clid === null")
                        assert not errors, errors
                    finally:
                        ctx.close()
                record("71 group classes and sessions use explicit callbacks", class_session_callbacks)

                def sports_settings_callbacks():
                    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, service_workers="block", accept_downloads=True)
                    try:
                        r = ctx.request.post(base + "/api/v1/auth/browser-login", headers={"Origin": base}, data={"email": "coach.qa@example.test", "password": PASSWORD, "role": "coach"})
                        assert r.status == 200
                        pg = monitor_page(ctx.new_page())
                        errors = []
                        pg.on("pageerror", lambda exc: errors.append(str(exc)))
                        pg.goto(base + "/coach.html", wait_until="domcontentloaded")
                        pg.locator("#side nav button").filter(has_text="لینک فرم").click()
                        url = pg.locator('[data-gf-intake="form-config"][data-gf-field="url"]')
                        url.fill(base + "/form.html")
                        url.press("Tab")
                        pg.locator("#side nav button").filter(has_text="رشته‌ها").click()
                        assert pg.evaluate("UI.screen") == "sports"
                        gym = pg.locator('[data-gf-sport="spGym"]')
                        gym.fill("QA Sports Club")
                        gym.press("Tab")
                        assert pg.evaluate("spCfg().gym") == "QA Sports Club"
                        only = pg.locator('[data-gf-sport="spOnly"]')
                        if not only.is_checked():
                            pg.locator('label.sw2:has([data-gf-sport="spOnly"])').click()
                        assert pg.evaluate("spCfg().only") == 1
                        toggle = pg.locator('[data-gf-sport="spOn"][data-gf-key="body"]')
                        if not toggle.is_checked():
                            pg.locator('label.sw:has([data-gf-sport="spOn"][data-gf-key="body"])').click()
                        assert pg.evaluate("Object.hasOwn(spCfg().on,'body')")
                        coach = pg.locator('[data-gf-sport="spf"][data-gf-key="body"][data-gf-field="coach"]')
                        coach.fill("QA Sports Coach")
                        coach.press("Tab")
                        assert pg.evaluate("spCfg().on.body.coach") == "QA Sports Coach"
                        time_field = pg.locator('[data-gf-sport="spf"][data-gf-key="body"][data-gf-field="time"]')
                        time_field.fill("18:00")
                        time_field.press("Tab")
                        assert pg.evaluate("spCfg().on.body.time") == "18:00"
                        before = pg.evaluate("spCfg().custom.length")
                        pg.locator("#spcN").fill("QA Custom Sport")
                        pg.locator("#spcB").select_option("body")
                        pg.locator('[data-gf-sport="spAdd"]').click()
                        assert pg.evaluate("spCfg().custom.length") == before + 1
                        custom_key = pg.evaluate("spCfg().custom.at(-1).k")
                        assert pg.evaluate("k => Object.hasOwn(SPORTS,k) && Object.hasOwn(spCfg().on,k)", custom_key)
                        assert "#sc=" in pg.evaluate("formLink('sport.html')")
                        with pg.expect_download(timeout=10000) as download_info:
                            pg.locator('[data-gf-sport="spJson"]').click()
                        download = download_info.value
                        assert download.suggested_filename == "sports-config.json"
                        config = json.loads(download.path().read_text(encoding="utf-8"))
                        assert config["g"] == "QA Sports Club" and config["f"] == 1
                        assert any(row[0] == "body" and row[1] == "QA Sports Coach" for row in config["o"])
                        assert any(row[0] == custom_key and row[1] == "QA Custom Sport" and row[2] == "body" for row in config["x"])
                        pg.locator('label.sw:has([data-gf-sport="spOn"][data-gf-key="body"])').click()
                        assert pg.evaluate("!Object.hasOwn(spCfg().on,'body')")
                        assert pg.locator('[data-gf-sport][onclick],[data-gf-sport][onchange],[data-gf-sport][oninput]').count() == 0
                        assert not errors, errors
                    finally:
                        ctx.close()
                record("72 sports catalog, custom sport and configuration export use explicit callbacks", sports_settings_callbacks)

                def nutrition_bank_callbacks():
                    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, service_workers="block")
                    try:
                        r = ctx.request.post(base + "/api/v1/auth/browser-login", headers={"Origin": base}, data={"email": "coach.qa@example.test", "password": PASSWORD, "role": "coach"})
                        assert r.status == 200
                        pg = monitor_page(ctx.new_page())
                        errors = []
                        pg.on("pageerror", lambda exc: errors.append(str(exc)))
                        pg.on("dialog", lambda dialog: dialog.accept())
                        pg.goto(base + "/coach.html", wait_until="domcontentloaded")
                        pg.locator('[data-gf-command="new-client"]').click()
                        pg.locator('.studio-client-tabs [data-gf-nav]').filter(has_text="تغذیه").click()
                        assert pg.evaluate("UI.ctab") == "diet"
                        assert pg.evaluate("C().diet.meals.length") == 0
                        pg.locator('[data-gf-diet="preset-meals"]').click()
                        assert pg.evaluate("C().diet.meals.length") == 5
                        pg.locator('[data-gf-diet="add-meal"]').click()
                        assert pg.evaluate("C().diet.meals.length") == 6
                        pg.locator('[data-gf-diet="add-opt"][data-gf-i="5"]').click()
                        assert pg.evaluate("C().diet.meals[5].opts.length") == 2
                        pg.locator('[data-gf-diet="del-opt"][data-gf-i="5"][data-gf-j="1"]').click()
                        assert pg.evaluate("C().diet.meals[5].opts.length") == 1
                        pg.locator('[data-gf-diet="dsys"]').select_option("vegetarian")
                        assert pg.evaluate("C().diet.sys") == "vegetarian"
                        pg.locator('[data-gf-diet="mb-open"][data-gf-i="5"]').click()
                        assert pg.evaluate("gfDietBankMeal(C()) === C().diet.meals[5]")
                        pg.locator('[data-gf-diet="mb-sys"]').click()
                        assert pg.evaluate("UI.mb.sysOff") is True
                        pg.locator('[data-gf-diet="mb-type"][data-gf-value="bf"]').click()
                        assert pg.evaluate("UI.mb.t") == "bf"
                        query = pg.locator('[data-gf-diet="mb-set"][data-gf-field="q"]')
                        query.fill("QA-no-matching-food")
                        query.press("Tab")
                        assert pg.locator('[data-gf-diet="mb-add"]').count() == 0
                        pg.locator('[data-gf-diet="mb-clear"]').click()
                        pg.locator('[data-gf-diet="mb-set"][data-gf-field="sort"]').select_option("p")
                        entry = pg.locator('[data-gf-diet="mb-add"]').first
                        bid = int(entry.get_attribute("data-gf-i"))
                        entry.click()
                        assert pg.evaluate("C().diet.meals[5].opts[0].bid") == bid
                        pg.locator('[data-gf-diet="mb-close"]').click()
                        assert pg.evaluate("UI.mb === null")
                        pg.locator('[data-gf-diet="dsys"]').select_option("none")
                        pg.locator('[data-gf-diet="fast-on"][data-gf-value="1"]').click()
                        pg.locator('[data-gf-diet="fast-preset"][data-gf-value="free"]').click()
                        assert pg.evaluate("C().diet.fast.days.every(r=>r.every(v=>v===1))")
                        pg.locator('[data-gf-diet="fast-day"][data-gf-i="1"]').click()
                        pg.locator('[data-gf-diet="fast-brush"][data-gf-value="1"]').click()
                        pg.locator('[data-fh="1:12"]').click()
                        pg.locator('[data-gf-diet="fast-range"]').click()
                        pg.locator('[data-gf-diet="fast-copy"]').click()
                        pg.locator('[data-gf-diet="fast-clear-day"]').click()
                        assert pg.evaluate("C().diet.fast.days.every(r=>r.every(v=>v===1))")
                        pg.locator('[data-gf-diet="meal-at"][data-gf-i="0"]').select_option("12")
                        assert pg.evaluate("C().diet.meals[0].at") == 12
                        pg.locator('[data-gf-diet="fast-on"][data-gf-value="0"]').click()
                        assert pg.evaluate("C().diet.fast.on") is False
                        pg.locator('[data-gf-diet="del-meal"][data-gf-i="5"]').click()
                        assert pg.evaluate("C().diet.meals.length") == 5
                        assert pg.locator('[data-gf-diet][onclick],[data-gf-diet][onchange],[data-gf-diet][oninput]').count() == 0
                        assert not errors, errors
                    finally:
                        ctx.close()
                record("73 nutrition meals, food bank and schedule designer use explicit callbacks", nutrition_bank_callbacks)

                def correction_report_pdf_callbacks():
                    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, service_workers="block")
                    try:
                        r = ctx.request.post(base + "/api/v1/auth/browser-login", headers={"Origin": base}, data={"email": "coach.qa@example.test", "password": PASSWORD, "role": "coach"})
                        assert r.status == 200
                        pg = monitor_page(ctx.new_page())
                        errors = []
                        pg.on("pageerror", lambda exc: errors.append(str(exc)))
                        pg.goto(base + "/coach.html", wait_until="domcontentloaded")
                        pg.locator('[data-gf-command="new-client"]').click()
                        name = pg.locator('input[data-p="c.name"][data-gf-bind="change"]')
                        name.fill("QA Report Athlete")
                        name.press("Tab")
                        pg.locator('[data-gf-common="anomaly"][data-gf-i="0"]').click()
                        pg.locator('.studio-client-tabs [data-gf-nav]').filter(has_text="اصلاحی").click()
                        assert pg.evaluate("UI.ctab") == "corr"
                        pg.locator('[data-gf-report="corr-suggest"][data-gf-i="0"]').click()
                        count = pg.evaluate("C().corr.items.length")
                        assert count > 0
                        pg.locator('[data-gf-report="corr-suggest"][data-gf-i="0"]').click()
                        assert pg.evaluate("C().corr.items.length") == count
                        pg.locator('[data-gf-report="corr-add"]').click()
                        field = pg.locator(f'input[data-p="c.corr.items.{count}.name"]')
                        field.fill("QA Corrective Exercise")
                        field.press("Tab")
                        assert pg.evaluate("C().corr.items.at(-1).name") == "QA Corrective Exercise"
                        pg.locator('[data-gf-report="corr-add"]').click()
                        pg.locator(f'[data-gf-report="corr-delete"][data-gf-i="{count + 1}"]').click()
                        assert pg.evaluate("C().corr.items.length") == count + 1
                        # Synthetic local training data: isolate report selector and PDF week behavior.
                        pg.evaluate("""() => {
                            const c=C(), one=newEx('st',''), two=newEx('st','');
                            one.name='QA Strength One'; two.name='QA Strength Two';
                            one.weight=20; two.weight=30;
                            c.plan={id:uid(),title:'QA Weekly Plan',prog:2.5,rir:2,dl:0,days:['Day 1'],
                                    weeks:[[{ex:[one,two]}],[{ex:[clone(one),clone(two)]}]]};
                            c.logs={at:Date.now(),start:iso(),logs:{},weights:[],dietLog:{}};
                            UI.aw=0;render();
                        }""")
                        pg.locator('.studio-client-tabs [data-gf-nav]').filter(has_text="گزارش").click()
                        selector = pg.locator('[data-gf-report="analytics-ex"]')
                        selector.select_option(label="QA Strength Two")
                        assert pg.evaluate("UI.aex") == "QA Strength Two"
                        pg.locator('.studio-client-tabs [data-gf-nav]').filter(has_text="اصلاحی").click()
                        pg.locator('[data-gf-intake="pdf-corr"]').click()
                        assert pg.evaluate("gfPdfContextValid()")
                        pg.locator('[data-gf-report="pdf-backdrop"] h3').click()
                        assert pg.evaluate("UI.pdf")
                        pg.locator('[data-gf-report="pdf-close"]').click()
                        assert not pg.evaluate("UI.pdf")
                        pg.locator('[data-gf-intake="pdf-corr"]').click()
                        pg.locator('[data-gf-report="pdf-backdrop"]').dispatch_event("click")
                        assert not pg.evaluate("UI.pdf")
                        pg.locator('[data-gf-intake="pdf-corr"]').click()
                        pg.locator('[data-gf-report="pdf-option"][data-gf-key="plan"]').click()
                        pg.locator('[data-gf-report="pdf-week"]').select_option("1")
                        assert pg.evaluate("UI.po.week") == "1"
                        # Intercept only the OS print dialog; actual PDF HTML is generated by the app.
                        pg.evaluate("() => { window.__gfQaPrints=0; window.print=()=>{window.__gfQaPrints++}; }")
                        pg.locator('[data-gf-report="pdf-make"]').click()
                        deadline = time.monotonic() + 5
                        while time.monotonic() < deadline:
                            if pg.evaluate("() => window.__gfQaPrints") == 1:
                                break
                            time.sleep(0.05)
                        assert pg.evaluate("() => window.__gfQaPrints") == 1
                        content = pg.locator("#printroot").text_content()
                        assert "QA Report Athlete" in content and "QA Corrective Exercise" in content
                        assert "QA Weekly Plan" in content
                        assert pg.locator("#printroot .pwk").count() == 1
                        assert not pg.evaluate("UI.pdf") and pg.evaluate("UI.pdfContext === null")
                        pg.locator('[data-gf-intake="pdf-corr"]').click()
                        original = pg.evaluate("C().id")
                        # Simulate an externally triggered record transition while the modal is open.
                        pg.evaluate("A.newClient()")
                        assert pg.evaluate("C().id") != original
                        assert not pg.evaluate("UI.pdf") and pg.evaluate("UI.pdfContext === null")
                        assert pg.locator('[data-gf-report="pdf-make"]').count() == 0
                        assert pg.evaluate("window.__gfQaPrints") == 1
                        assert pg.locator('[data-gf-report][onclick],[data-gf-report][onchange],[data-gf-report][oninput]').count() == 0
                        assert not errors, errors
                    finally:
                        ctx.close()
                record("74 corrective exercises, progress selector and PDF use record-scoped callbacks", correction_report_pdf_callbacks)

                def athlete_execution_energy_callbacks():
                    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, service_workers="block")
                    try:
                        r = ctx.request.post(base + "/api/v1/auth/browser-login", headers={"Origin": base}, data={"email": "student.qa@example.test", "password": PASSWORD, "role": "student"})
                        assert r.status == 200
                        pg = monitor_page(ctx.new_page())
                        errors = []
                        pg.on("pageerror", lambda exc: errors.append(str(exc)))
                        pg.goto(base + "/student.html", wait_until="domcontentloaded")
                        # Synthetic plan and athlete data in this isolated browser only.
                        pg.evaluate("""() => {
                            const s=S(), strength=newEx('st',''), warm=newEx('cwu',''), interval=newEx('hiit','');
                            Object.assign(strength,{id:'qa-strength',name:'QA Strength',sets:2,rest:90,weight:'',ds:'QA movement instruction'});
                            Object.assign(warm,{id:'qa-warm',name:'QA Warmup',sets:1});
                            Object.assign(interval,{id:'qa-interval',name:'QA Interval',sets:2,rest:30});
                            s.profile={name:'QA Athlete',age:30,sex:'m',weight:70,height:175,sport:'body',activity:'2',goal:'keep'};
                            s.plan={id:uid(),title:'QA Execution',prog:2.5,rir:2,dl:0,days:['QA First Day','QA Second Day'],
                                weeks:[[{ex:[strength,warm,interval]},{ex:[clone(strength)]}]]};
                            s.logs={};s.trial={};s.weights=[];s.start=iso();
                            Object.assign(UI,{screen:null,sTab:'train',w:0,d:0,find:'',fx:'',hint:'',energyRestEdit:null});
                            render(false);
                        }""")
                        def action(name, eid=None, index=None):
                            css = f'[data-gf-execution="{name}"]'
                            if eid is not None:
                                css += f'[data-gf-id="{eid}"]'
                            if index is not None:
                                css += f'[data-gf-i="{index}"]'
                            return pg.locator(css)

                        def change_field(field, value):
                            field.fill(value)
                            field.press("Tab")

                        assert pg.locator('[data-gf-execution="duration"]').count() == 0
                        pg.locator('[data-gf-execution="energy-enable"][value="enabled"]').click()
                        assert pg.evaluate("S().logs['0-0'].energyTracking.enabled") is True
                        duration = action("duration", "qa-strength", 0)
                        change_field(duration, "00:35")
                        assert pg.evaluate("S().logs['0-0'].sets['qa-strength'][0].energyTiming.durationSeconds") == 35
                        assert pg.evaluate("S().logs['0-0'].sets['qa-strength'][0].energyTiming.recordingMethod") == "user_estimated"
                        change_field(duration, "00:99")
                        assert pg.evaluate("S().logs['0-0'].sets['qa-strength'][0].energyTiming.durationSeconds") == 35
                        action("rest-confirm", "qa-strength").click()
                        assert pg.evaluate("S().logs['0-0'].energyTracking.exercises['qa-strength'].averageRestSeconds") == 90
                        assert pg.evaluate("S().logs['0-0'].energyTracking.exercises['qa-strength'].averageRestRecordingMethod") == "athlete_confirmed_coach_prescription"
                        change_field(action("rest-average", "qa-strength"), "01:15")
                        assert pg.evaluate("S().logs['0-0'].energyTracking.exercises['qa-strength'].averageRestSeconds") == 75
                        action("rest-toggle", "qa-strength").click()
                        assert action("rest-override", "qa-strength", 1).count() == 0
                        change_field(action("rest-override", "qa-strength", 0), "00:25")
                        assert pg.evaluate("S().logs['0-0'].energyTracking.exercises['qa-strength'].restOverrides['0'].durationSeconds") == 25
                        action("rest-toggle", "qa-strength").click()
                        assert action("rest-override", "qa-strength", 0).count() == 0
                        action("segment-role", "qa-warm").select_option("warmup")
                        assert pg.evaluate("S().logs['0-0'].energyTracking.exercises['qa-warm'].segmentRole") == "warmup"
                        action("recovery-type", "qa-interval").select_option("active_recovery")
                        assert pg.evaluate("S().logs['0-0'].energyTracking.exercises['qa-interval'].recoveryType") == "active_recovery"
                        action("hint", "qa-strength").click()
                        assert pg.get_by_text("QA movement instruction", exact=True).is_visible()
                        action("hint", "qa-strength").click()
                        action("trial-open", "qa-strength").click()
                        action("trial-close", "qa-strength").click()
                        assert pg.locator("#tw").count() == 0
                        action("trial-open", "qa-strength").click()
                        pg.locator("#tw").fill("20")
                        pg.locator("#tr").fill("10")
                        action("trial-save", "qa-strength").click()
                        assert pg.evaluate("S().trial['QA Strength'].w") == 20
                        assert pg.evaluate("S().trial['QA Strength'].r") == 10
                        action("trial-formula", "qa-strength").click()
                        assert pg.evaluate("UI.fx") == "qa-strength"
                        pg.locator('[data-gf-execution="energy-enable"][value="disabled"]').click()
                        assert pg.evaluate("S().logs['0-0'].energyTracking.enabled") is False
                        assert action("duration", "qa-strength", 0).count() == 0
                        assert pg.evaluate("S().logs['0-0'].sets['qa-strength'][0].energyTiming.durationSeconds") == 35
                        pg.locator('[data-gf-nav]').filter(has_text="QA Second Day").click()
                        assert pg.evaluate("UI.d") == 1
                        pg.locator('[data-gf-execution="energy-enable"][value="enabled"]').click()
                        # Same movement ID on another day: reject a stale command from day zero.
                        pg.evaluate("""() => {
                            const input=document.createElement('input');
                            Object.assign(input.dataset,{gfExecution:'duration',gfId:'qa-strength',gfI:'0',gfSession:'0-0'});
                            input.value='99';document.querySelector('#app').appendChild(input);
                            input.dispatchEvent(new Event('change',{bubbles:true}));input.remove();
                        }""")
                        assert pg.evaluate("!S().logs['0-1'].sets['qa-strength']?.[0]?.energyTiming")
                        change_field(action("duration", "qa-strength", 0), "00:40")
                        assert pg.evaluate("S().logs['0-1'].sets['qa-strength'][0].energyTiming.durationSeconds") == 40
                        assert pg.evaluate("S().logs['0-0'].sets['qa-strength'][0].energyTiming.durationSeconds") == 35
                        assert pg.locator('[data-gf-execution][onclick],[data-gf-execution][onchange],[data-gf-execution][oninput]').count() == 0
                        # The integrated athlete schematic is an independent generated bundle.
                        trigger = pg.locator('[data-gf-schematic-index="0"][data-gf-schematic-session="0-1"]')
                        trigger.click()
                        dialog = pg.locator(".gf-athlete-schematic-dialog")
                        assert dialog.is_visible()
                        assert dialog.locator("iframe").count() == 0  # Unmatched QA exercise: no guessed map.
                        dialog.locator("button").click()
                        assert dialog.count() == 0
                        known_name = pg.evaluate("""() => {
                            const records=GF_ATHLETE_PREVIEW_RECORDS;
                            const r=records.find(x=>x.name&&records.filter(y=>y.name===x.name).length===1);
                            const ex=newEx('st','');
                            Object.assign(ex,{id:'qa-schematic',name:r.name,m:r.m||'',s:r.s||'',weight:10,sets:1});
                            S().plan.weeks[0][1].ex.push(ex);render(false);return r.name;
                        }""")
                        pg.locator('[data-gf-schematic-index="1"][data-gf-schematic-session="0-1"]').click()
                        assert dialog.locator("iframe").get_attribute("sandbox") == "allow-scripts"
                        preview = pg.frame_locator(".gf-athlete-schematic-dialog iframe")
                        preview.locator("#exerciseTitle").filter(has_text=known_name).wait_for(state="visible", timeout=15000)
                        assert preview.locator("#exerciseTitle").text_content() == known_name
                        preview.locator("#view").select_option("front")
                        assert preview.locator("#view").input_value() == "front"
                        dialog.locator("button").click()
                        assert dialog.count() == 0
                        assert pg.locator('[data-gf-schematic-index][onclick]').count() == 0
                        assert not errors, errors
                    finally:
                        ctx.close()
                record("75 athlete execution energy, trial weight, help and read-only schematic use scoped callbacks", athlete_execution_energy_callbacks)

                def auxiliary_page_callbacks():
                    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, service_workers="block")
                    try:
                        pg = monitor_page(ctx.new_page())
                        errors = []
                        pg.on("pageerror", lambda exc: errors.append(str(exc)))

                        def visit(name):
                            response = pg.goto(base + "/" + name + ".html", wait_until="domcontentloaded")
                            assert response and response.status == 200 and urlsplit(pg.url).path == "/" + name + ".html", name
                            policy = response.headers.get("content-security-policy" if strict_all else "content-security-policy-report-only", "")
                            assert "script-src-attr 'none'" in policy, name + " candidate policy"
                            assert not pg.evaluate("""() => [...document.querySelectorAll('*')].some(
                                el => [...el.attributes].some(a => /^on[a-z]+$/i.test(a.name)))"""), name + " inline attribute"

                        visit("index")
                        visit("login")
                        pg.locator("#roleCoach").wait_for(state="visible")
                        for name in ("form", "sport"):
                            visit(name)
                            if pg.locator("#gfPrivacyGate").count():
                                pg.locator("#gfPrivacyAgree").check()
                                pg.locator("#gfPrivacyAccept").click()
                                pg.locator("#gfPrivacyGate").wait_for(state="detached")
                            theme = pg.locator("#studio-public-theme")
                            previous = theme.get_attribute("aria-pressed")
                            theme.click()
                            assert theme.get_attribute("aria-pressed") == ("false" if previous == "true" else "true"), name + " theme"
                            pg.locator("#bNext").wait_for(state="visible")
                            if name == "form":
                                pg.locator("#name").fill("QA Release Audit")
                                assert pg.locator("#name").input_value() == "QA Release Audit"

                        login = ctx.request.post(base + "/api/v1/auth/browser-login",
                            headers={"Origin": base}, data={"email": "coach.qa@example.test", "password": PASSWORD, "role": "coach"})
                        assert login.status == 200
                        visit("athletes")
                        pg.locator("#refresh").wait_for(state="visible")
                        pg.locator("#refresh").click()
                        visit("migration")
                        pg.locator("#back").wait_for(state="visible")
                        assert pg.locator("#back").get_attribute("href") == "/coach.html"
                        pg.locator("#refresh").click()
                        visit("privacy")
                        pg.locator("#exportBtn").wait_for(state="visible")
                        # Read-only check: the separate privacy tests cover consent and data controls.
                        assert pg.locator("#withdrawBtn").count() == 1
                        pg.wait_for_timeout(250)
                        assert not errors, errors
                    finally:
                        ctx.close()
                record("76 public form, sport, athlete, migration and privacy pages run with scoped CSP", auxiliary_page_callbacks)

                for trace_name, trace_ctx in trace_contexts:
                    try:
                        trace_path = artifact_dir / f"{trace_name}-trace.zip"
                        trace_ctx.tracing.stop(path=str(trace_path))
                        trace_paths.append(str(trace_path.relative_to(REPORTS)).replace("\\", "/"))
                    except Exception:
                        pass
                browser.close()

        except Exception as exc:
            result_rows.append({"name": "QA ENGINE STARTUP", "status": "FAIL", "detail": str(exc), "trace": traceback.format_exc(limit=8)})
            print("[FAIL] QA ENGINE STARTUP —", exc, flush=True)
        finally:
            if proc.poll() is None:
                proc.terminate()
                try: proc.wait(timeout=8)
                except subprocess.TimeoutExpired:
                    proc.kill(); proc.wait(timeout=5)

    passed = sum(x["status"] == "PASS" for x in result_rows)
    failed = sum(x["status"] == "FAIL" for x in result_rows)
    blocked = sum(x["status"] == "BLOCKED" for x in result_rows)
    missing_enforced = sorted(enforced_expected - enforced_pages)
    csp_gate_failed = bool(csp_violations or csp_enforced_violations or missing_enforced or enforcement_errors)
    overall_status = ("FAIL" if failed or csp_gate_failed or len(result_rows) != 76 else
                      "INCOMPLETE" if blocked else "PASS")
    report = {
        "product": "GrowFit QA Engine",
        "created_at": time.strftime("%Y-%m-%d %H:%M:%S"),
        "base_url": "temporary loopback server; temporary database only",
        "browser": {"engine": "Chromium", "version": browser_version},
        "artifacts_directory": str(artifact_dir.relative_to(REPORTS)).replace("\\", "/"),
        "trace_files": trace_paths,
        "summary": {"total": len(result_rows), "passed": passed, "failed": failed, "blocked": blocked, "status": overall_status},
        "scenarios": result_rows,
        "viewport_sweep": viewport_rows,
        "browser_page_errors": page_errors,
        "browser_console_errors": console_errors,
        "csp_report_only_violations": csp_violations,
        "csp_delivery_windows": csp_scenario_windows,
        "csp_outside_scenario_windows": len(csp_violations)-sum(x["report_only_received"] for x in csp_scenario_windows),
        "csp_enforced_violations": csp_enforced_violations,
        "csp_expected_enforced_pages": sorted(enforced_expected),
        "csp_enforced_pages": sorted(enforced_pages),
        "csp_missing_enforced_pages": missing_enforced,
        "csp_enforcement_errors": enforcement_errors,
        "csp_release_gate": "FAIL" if csp_gate_failed else "PASS",
        "failed_requests": request_failures,
        "cancelled_requests": request_cancellations,
    }
    json_path = REPORTS / f"report-{stamp}.json"
    html_path = REPORTS / f"report-{stamp}.html"
    latest_json = REPORTS / "latest.json"
    latest_html = REPORTS / "latest.html"
    json_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    latest_json.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    rows = "".join(
        f"<tr><td>{html.escape(x['name'])}</td><td class='{x['status'].lower()}'>{x['status']}</td><td>{x.get('duration_ms',0)} ms</td><td><pre>{html.escape(x.get('detail',''))}</pre></td></tr>"
        for x in result_rows
    )
    view_rows = "".join(
        f"<tr><td>{html.escape(x['page'])}</td><td>{x['width']}</td><td>{x['doc']}</td><td>{x['body']}</td><td class='{('fail' if x['horizontal_overflow'] else 'pass')}'>{'OVERFLOW' if x['horizontal_overflow'] else 'OK'}</td></tr>"
        for x in viewport_rows
    )
    artifact_links = []
    for item in result_rows:
        for shot in item.get("screenshots", []):
            artifact_links.append(f"<li>{html.escape(item['name'])}: <a href='{html.escape(shot)}'>اسکرین‌شات</a></li>")
    for trace in trace_paths:
        artifact_links.append(f"<li>فایل Trace: <a href='{html.escape(trace)}'>{html.escape(trace)}</a></li>")
    artifacts_html = "".join(artifact_links) or "<li>در این اجرا فایل خطا/Trace ثبت نشده است.</li>"
    page_html = f"""<!doctype html><html lang='fa' dir='rtl'><meta charset='utf-8'><meta name='viewport' content='width=device-width'><title>گزارش GrowFit QA</title><style>body{{font:14px/1.8 Tahoma,Arial;background:#101510;color:#edf3e8;margin:0;padding:24px}}main{{max-width:1100px;margin:auto}}h1,h2{{color:#d4fc79}}.summary{{display:flex;gap:12px;flex-wrap:wrap}}.box{{background:#1c261d;padding:14px 20px;border-radius:14px}}table{{width:100%;border-collapse:collapse;background:#182019;margin:16px 0}}td,th{{padding:9px;border-bottom:1px solid #39463a;text-align:right;vertical-align:top}}.pass{{color:#a9e67c;font-weight:bold}}.fail{{color:#ff9d91;font-weight:bold}}.blocked{{color:#ffd479;font-weight:bold}}pre{{white-space:pre-wrap;max-width:560px;overflow-wrap:anywhere;margin:0}}small{{color:#aebaaa}}a{{color:#c5ee83}}</style><main><h1>گزارش خودکار GrowFit QA</h1><small>{html.escape(report['created_at'])} · دیتابیس آزمایشی موقت · Chromium {html.escape(browser_version)}</small><div class='summary'><div class='box'>کل سناریوها: <b>{len(result_rows)}</b></div><div class='box pass'>موفق: <b>{passed}</b></div><div class='box fail'>ناموفق: <b>{failed}</b></div><div class='box blocked'>مسدود محیط اجرا: <b>{blocked}</b></div></div><h2>سناریوها</h2><table><thead><tr><th>سناریو</th><th>نتیجه</th><th>زمان</th><th>جزئیات</th></tr></thead><tbody>{rows}</tbody></table><h2>بررسی اندازه نمایشگر</h2><table><thead><tr><th>صفحه</th><th>عرض</th><th>عرض سند</th><th>عرض بدنه</th><th>نتیجه</th></tr></thead><tbody>{view_rows}</tbody></table><h2>فایل‌های بررسی خطا</h2><ul>{artifacts_html}</ul><h2>نقض‌های CSP در حالت Report-Only</h2><pre>{html.escape(chr(10).join(csp_violations) or 'موردی ثبت نشد')}</pre><h2>خطاهای واقعی مرورگر و شبکه</h2><pre>{html.escape(chr(10).join(page_errors + console_errors + request_failures + csp_enforced_violations) or 'موردی ثبت نشد')}</pre><h2>درخواست‌های لغوشده هنگام جابه‌جایی صفحه</h2><pre>{html.escape(chr(10).join(request_cancellations) or 'موردی ثبت نشد')}</pre></main></html>"""
    html_path.write_text(page_html, encoding="utf-8")
    latest_html.write_text(page_html, encoding="utf-8")

    print("\n===== GROWFIT QA SUMMARY =====")
    print(f"Total: {len(result_rows)} | PASS: {passed} | FAIL: {failed} | BLOCKED: {blocked}")
    csp_counts: dict[str, int] = {}
    for violation in csp_violations:
        normalized = violation
        csp_counts[normalized] = csp_counts.get(normalized, 0) + 1
    print(f"CSP Report-Only violations: {len(csp_violations)}")
    print("CSP test mode:", "ALL NON-ADMIN PAGES ENFORCED (isolated)" if strict_all else "DASHBOARDS ENFORCED (isolated)" if strict_dash else "REPORT-ONLY")
    print("CSP enforced page coverage:", f"{len(enforced_pages)}/{len(enforced_expected)}" if enforced_expected else "not requested")
    if enforced_expected:
        print("CSP pages enforced:", ", ".join(sorted(enforced_pages)))
    if missing_enforced:
        print("CSP missing enforced pages:", ", ".join(missing_enforced))
    for error in enforcement_errors:
        print("CSP header error:", error)
    print("CSP release gate:", report["csp_release_gate"])
    print(f"CSP Enforced violations: {len(csp_enforced_violations)}")
    print("CSP Report-Only unique messages:")
    for message, count in sorted(csp_counts.items(), key=lambda item: (-item[1], item[0]))[:80]:
        print(f"  [{count}] {message}")
    print("CSP report-only received by scenario (delivery window, not exact attribution):")
    for row in csp_scenario_windows:
        if row["report_only_received"]:
            print(f"  [{row['report_only_received']}] {row['scenario']}")
    print(f"Outside scenario windows: {report['csp_outside_scenario_windows']}")
    print(f"HTML report: {latest_html}")
    print(f"JSON report: {latest_json}")
    print("Production database: NOT TOUCHED")
    return 0 if overall_status == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
