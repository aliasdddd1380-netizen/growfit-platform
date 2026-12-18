"""GrowFit server foundation. Private endpoints intentionally absent until auth."""
from contextlib import asynccontextmanager
from pathlib import Path
import os
import sqlite3
from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import JSONResponse, HTMLResponse, FileResponse, RedirectResponse
from db import connect, migrate, SCHEMA_VERSION
from auth import router, current_user, external_scheme
from migration_api import router as migration_router
from workspace import router as workspace_router
from links import router as links_router
from athletes import router as athletes_router
from messaging import router as messaging_router
from privacy import router as privacy_router, PRIVACY_POLICY_VERSION
from admin import router as admin_router
from training_plans import router as training_plans_router
from staging_safety import validate_staging_database
import json
import secrets
from html.parser import HTMLParser


ADMIN_CSP = (
    "default-src 'none'; script-src 'self'; script-src-attr 'none'; "
    "style-src 'self'; img-src 'self' data:; font-src 'self'; "
    "connect-src 'self'; form-action 'self'; frame-ancestors 'none'; "
    "base-uri 'none'; object-src 'none'"
)


def script_json(value):
    # JSON embedded in an HTML script element must never contain a closing tag.
    return json.dumps(value).replace("&", "\\u0026").replace("<", "\\u003c").replace(">", "\\u003e")


class _TrustedScriptTags(HTMLParser):
    """Locate inline scripts in server-controlled HTML, not in user HTML."""
    def __init__(self, text):
        super().__init__(convert_charrefs=False)
        self.offsets = [0]
        for line in text.split("\n")[:-1]:
            self.offsets.append(self.offsets[-1] + len(line) + 1)
        self.inserts = []

    def handle_starttag(self, tag, attrs):
        if tag == "script" and not any(k in ("src", "nonce") for k, _ in attrs):
            line, column = self.getpos()
            self.inserts.append(self.offsets[line - 1] + column + len("<script"))


def trusted_html(text, request):
    # Only call on built templates and the escaped server bootstrap.
    parser = _TrustedScriptTags(text)
    parser.feed(text)
    parser.close()
    parts = []
    previous = 0
    for pos in parser.inserts:
        parts.extend((text[previous:pos], ' nonce="' + request.state.csp_nonce + '"'))
        previous = pos
    parts.append(text[previous:])
    return HTMLResponse("".join(parts))


def create_app(db_path=None):
    path = Path(db_path or os.environ.get('GROWFIT_DB_PATH', Path(__file__).parent/'data'/'growfit.sqlite3')).resolve()
    @asynccontextmanager
    async def lifespan(app):
        if os.environ.get('GROWFIT_ENV') == 'staging':
            # Validate the explicitly selected database read-only before any migration.
            # A missing/incorrect DB must fail startup, never create a blank fallback DB.
            validate_staging_database(db_path=path, marker_path=os.environ.get('GROWFIT_STAGING_MARKER'), repo_root=Path(__file__).resolve().parents[1], expected_schema=SCHEMA_VERSION)
        migrate(path)
        yield
    app = FastAPI(title='GrowFit foundation', version='0.4.8', lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    @app.get('/api/v1/health')
    def health():
        return {'status':'ok'}
    @app.get('/api/v1/ready')
    def ready():
        try:
            with connect(path) as con:
                version = con.execute('PRAGMA user_version').fetchone()[0]
                con.execute('SELECT 1 FROM accounts LIMIT 1')
                con.execute('SELECT 1 FROM coach_student_links LIMIT 1')
                con.execute('SELECT 1 FROM private_documents LIMIT 1')
                con.execute('SELECT 1 FROM athlete_profiles LIMIT 1')
                con.execute('SELECT 1 FROM athlete_assessments LIMIT 1')
                con.execute('SELECT 1 FROM athlete_grants LIMIT 1')
                con.execute('SELECT 1 FROM coach_student_messages LIMIT 1')
                con.execute('SELECT 1 FROM privacy_consents LIMIT 1')
                con.execute('SELECT 1 FROM privacy_requests LIMIT 1')
            if version != SCHEMA_VERSION:
                raise RuntimeError('Invalid schema')
            return {'status':'ready','schema_version':version}
        except (sqlite3.Error, RuntimeError):
            return JSONResponse({'status':'unavailable'}, status_code=503)
    app.include_router(router(path))
    app.include_router(migration_router(path))
    app.include_router(workspace_router(path))
    app.include_router(links_router(path))
    app.include_router(athletes_router(path))
    app.include_router(messaging_router(path))
    app.include_router(privacy_router(path))
    app.include_router(admin_router(path))
    app.include_router(training_plans_router(path))
    dist=Path(__file__).resolve().parent.parent/'source'/'dist'
    @app.get('/')
    def home(): return RedirectResponse('/index.html',status_code=302)
    @app.get('/{name}')
    def page(name:str,request:Request):
        if name in ('coach.html','student.html','migration.html','athletes.html','privacy.html'):
            has_coach = bool(request.cookies.get('gf_coach_session'))
            has_student = bool(request.cookies.get('gf_student_session'))
            if name in ('coach.html','student.html'):
                expected_role = name[:-5]
            else:
                expected_role = request.query_params.get('role') or request.headers.get('x-growfit-role')
                if expected_role not in ('coach','student'):
                    expected_role = 'coach' if has_coach and not has_student else 'student' if has_student and not has_coach else None
            if name == 'privacy.html' and expected_role not in ('coach','student'):
                # Public visitors can read the notice; signed-in visitors with both
                # role cookies use the latest legacy session to open account controls.
                try:
                    inferred=current_user(path,request)
                    expected_role=inferred['role']
                except HTTPException:
                    text=(dist/name).read_text(encoding='utf-8')
                    return trusted_html(text, request)
            if expected_role not in ('coach','student'):
                # Older single-session bookmarks can still infer their role.
                try:
                    u=current_user(path,request)
                    expected_role=u['role']
                except HTTPException:
                    return RedirectResponse('/login.html',status_code=302)
            try:
                u=current_user(path,request,expected_role=expected_role)
            except HTTPException:
                # Old installations have only gf_session. Keep their previous
                # redirect behavior; new role-specific cookies never redirect
                # one role tab into the other role's dashboard.
                if not has_coach and not has_student and name in ('coach.html','student.html'):
                    try:
                        u=current_user(path,request)
                    except HTTPException:
                        return RedirectResponse('/login.html',status_code=302)
                else:
                    return RedirectResponse('/login.html?role='+expected_role,status_code=302)
            if name in ('coach.html','student.html') and name != u['role']+'.html':
                return RedirectResponse('/'+u['role']+'.html',status_code=302)
            if name in ('migration.html','athletes.html') and request.query_params.get('role') not in (None,u['role']):
                return RedirectResponse('/login.html',status_code=302)
            if name != 'privacy.html':
                with connect(path) as con:
                    consent=con.execute('SELECT 1 FROM privacy_consents WHERE account_id=? AND policy_version=?',(u['id'],PRIVACY_POLICY_VERSION)).fetchone()
                if not consent:
                    from urllib.parse import quote
                    return RedirectResponse('/privacy.html?role='+u['role']+'&next='+quote('/'+name),status_code=302)
            text=(dist/name).read_text(encoding='utf-8')
            data=script_json({'id':u['id'],'role':u['role'],'first_name':u['first_name'],'last_name':u['last_name'],'phone':u['phone'],'gender':u['gender']})
            bootstrap = (
                '<script>window.GF_SERVER='+data+';document.documentElement.dataset.gfRole=window.GF_SERVER.role;document.documentElement.dataset.gfGender=window.GF_SERVER.gender||"unspecified";'
                '(()=>{const role=window.GF_SERVER.role, nativeFetch=window.fetch.bind(window);'
                'window.fetch=(input,init)=>{try{const url=new URL(typeof input==="string"?input:input.url,location.href);'
                'if(url.origin===location.origin){const headers=new Headers(input instanceof Request?input.headers:undefined);'
                'if(init&&init.headers)new Headers(init.headers).forEach((v,k)=>headers.set(k,v));'
                'headers.set("X-GrowFit-Role",role);init={...(init||{}),headers};}}catch(e){}'
                'return nativeFetch(input,init);};})();</script>'
            )
            profile_script = '<script src="/profile-completion.js" defer></script>' if name in ('coach.html','student.html') else ''
            return trusted_html(text.replace('<head>','<head>'+bootstrap+profile_script,1), request)
        if name=='admin.html':
            return HTMLResponse((dist/name).read_text(encoding='utf-8'))
        if name=='login.html':
            text=(dist/name).read_text(encoding='utf-8')
            return trusted_html(text.replace('<head>','<head><script>window.GF_SERVER_LOGIN=true;</script>',1), request)
        if name in ('index.html','form.html','sport.html'):
            return trusted_html((dist/name).read_text(encoding='utf-8'), request)
        if name=='sw.js':
            from fastapi.responses import Response
            return Response("self.addEventListener('install',e=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('growfit-')).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));",media_type='application/javascript')
        if name in ('admin.css','admin.js','next-entry.css','growfit-fonts.css','gf-persian-regular.ttf','gf-persian-bold.ttf','space-men-strength.webp','space-women-fitness.webp','space-outdoor-running.webp','space-coaching-studio.webp','dashboard-men.webp','dashboard-women.webp','coach-men.webp','coach-women.webp','profile-completion.js','sw.js','manifest-coach.json','manifest-student.json','icon-192.png','icon-512.png','icon-maskable-512.png','apple-touch-icon.png','server-entry.js','plan-sharing.js','workspace-ui.js','auto-sync.js','athletes-ui.js','gf-body-heat-assets.js','gf-body-heat-data.js','gf-body-heat-map.js','gf-body-heat-map.css','gf-exercise-workspace.js','gf-exercise-workspace.css','gf-exercise-workspace-rules.js','gf-schematic-map-assets.js','gf-schematic-map-data.js','gf-schematic-map-core.js','gf-schematic-map-picker.js','gf-schematic-engine.js','growfit-exercise-timer-v9.js'):
            media = 'font/ttf' if name.endswith('.ttf') else 'image/webp' if name.endswith('.webp') else 'application/javascript' if name.endswith('.js') else 'text/css' if name.endswith('.css') else None
            return FileResponse(dist/name, media_type=media)
        raise HTTPException(404,'Not found')
    @app.middleware("http")
    async def no_cache(request, call_next):
        request.state.csp_nonce = secrets.token_urlsafe(24)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Content-Security-Policy"] = "frame-ancestors 'none'; base-uri 'self'; object-src 'none'"
        # F-03 rollout starts in report-only mode: current application templates
        # intentionally contain inline scripts and event handlers. This strict
        # candidate policy records violations without breaking existing flows.
        if request.url.path == "/admin.html" and response.status_code == 200:
            response.headers["Content-Security-Policy"] = ADMIN_CSP
        response.headers["Content-Security-Policy-Report-Only"] = (
            "default-src 'self'; "
            f"script-src 'self' 'nonce-{request.state.csp_nonce}'; "
            "script-src-attr 'none'; "
            "style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data: blob: https:; "
            "font-src 'self' data:; "
            "connect-src 'self' https: wss:; "
            "media-src 'self' data: blob: https:; "
            "worker-src 'self' blob:; "
            "manifest-src 'self'; "
            "object-src 'none'; "
            "base-uri 'self'; "
            "frame-ancestors 'none'; "
            "form-action 'self'"
        )
        if external_scheme(request) == 'https':
            response.headers["Strict-Transport-Security"] = "max-age=31536000"
        return response
    return app

app = create_app()
