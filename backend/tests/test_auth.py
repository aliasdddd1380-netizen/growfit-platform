import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import pytest
from fastapi.testclient import TestClient
from app import create_app
from auth import issue_reset
from db import connect

@pytest.fixture
def env(tmp_path):
    p=tmp_path/'db.sqlite'
    with TestClient(create_app(p)) as c: yield c,p

def reg(c,role='coach',email='a@example.com',password='correct horse battery'):
    return c.post('/api/v1/auth/register',json=dict(email=email,password=password,role=role,first_name='آرمان',last_name='آزادی',phone='09121234567',gender='male',privacy_consent=True))
def login(c,email='a@example.com',password='correct horse battery'):
    return c.post('/api/v1/auth/login',json=dict(email=email,password=password))
def headers(c): return {'Authorization':'Bearer '+login(c).json()['access_token']}
def test_register_hash(env):
    c,p=env; assert reg(c).status_code==201
    with connect(p) as db: assert 'correct horse' not in db.execute('SELECT password_hash FROM accounts').fetchone()[0]

def test_register_saves_iranian_profile_and_normalizes_persian_phone(env):
    c,p=env
    response=c.post('/api/v1/auth/register',json={
        'email':'profile@example.com','password':'correct horse battery','role':'student',
        'first_name':'مینا','last_name':'رضایی','phone':'۰۹۱۲۱۲۳۴۵۶۷','gender':'female','privacy_consent':True
    })
    assert response.status_code==201
    with connect(p) as db:
        row=db.execute("SELECT first_name,last_name,phone,gender FROM accounts WHERE email='profile@example.com'").fetchone()
    assert row==('مینا','رضایی','09121234567','female')
    token=c.post('/api/v1/auth/login',json={'email':'profile@example.com','password':'correct horse battery'}).json()['access_token']
    me=c.get('/api/v1/auth/me',headers={'Authorization':'Bearer '+token}).json()
    assert (me['first_name'],me['last_name'],me['phone'],me['gender'])==row

def test_register_rejects_invalid_iranian_mobile(env):
    c,p=env
    response=c.post('/api/v1/auth/register',json={
        'email':'bad-phone@example.com','password':'correct horse battery','role':'student',
        'first_name':'مینا','last_name':'رضایی','phone':'12345','gender':'female','privacy_consent':True
    })
    assert response.status_code==422

def test_register_requires_profile_fields(env):
    c,p=env
    response=c.post('/api/v1/auth/register',json={'email':'missing-profile@example.com','password':'correct horse battery','role':'student','privacy_consent':True})
    assert response.status_code==422

def test_profile_update_for_legacy_account(env):
    c,p=env
    from auth import password_hash, PRIVACY_POLICY_VERSION
    with connect(p) as db:
        db.execute("INSERT INTO accounts(id,email,password_hash,role) VALUES('legacy','legacy@example.com',?,'student')",(password_hash('correct horse battery'),))
        db.execute("INSERT INTO privacy_consents(account_id,policy_version,source) VALUES('legacy',?,'test')",(PRIVACY_POLICY_VERSION,))
        db.commit()
    origin={'Origin':'http://testserver'}
    login=c.post('/api/v1/auth/browser-login',headers=origin,json={'email':'legacy@example.com','password':'correct horse battery','role':'student'})
    assert login.status_code==200
    page=c.get('/student.html')
    assert page.status_code==200 and 'profile-completion.js' in page.text and 'unspecified' in page.text
    updated=c.patch('/api/v1/auth/profile',headers={'X-GrowFit-Role':'student',**origin},json={
        'first_name':'مینا','last_name':'رضایی','phone':'09123456789','gender':'female'
    })
    assert updated.status_code==200 and updated.json()['gender']=='female'
    assert c.get('/api/v1/auth/me',headers={'X-GrowFit-Role':'student'}).json()['first_name']=='مینا'

def test_duplicate(env):
    c,p=env; reg(c); assert reg(c,email='A@example.com').status_code==409
def test_short_password(env): assert reg(env[0],password='short').status_code==422
def test_admin_role(env): assert reg(env[0],role='admin').status_code==422
def test_wrong_password(env):
    c,p=env; reg(c); assert login(c,password='wrong').status_code==401
def test_missing_auth(env): assert env[0].get('/api/v1/auth/me').status_code==401
def test_me_logout(env):
    c,p=env; reg(c); h=headers(c); assert c.get('/api/v1/auth/me',headers=h).json()['role']=='coach'; assert c.post('/api/v1/auth/logout',headers=h).status_code==200; assert c.get('/api/v1/auth/me',headers=h).status_code==401
def test_student_denied(env):
    c,p=env; reg(c,'student'); assert c.get('/api/v1/auth/coach-check',headers=headers(c)).status_code==403
def test_coach_allowed(env):
    c,p=env; reg(c); assert c.get('/api/v1/auth/coach-check',headers=headers(c)).status_code==200
def test_expiry(env):
    c,p=env; reg(c); h=headers(c)
    with connect(p) as db: db.execute('UPDATE sessions SET expires_at=0'); db.commit()
    assert c.get('/api/v1/auth/me',headers=h).status_code==401
def test_disabled(env):
    c,p=env; reg(c); h=headers(c)
    with connect(p) as db: db.execute('UPDATE accounts SET disabled_at=CURRENT_TIMESTAMP'); db.commit()
    assert c.get('/api/v1/auth/me',headers=h).status_code==401; assert login(c).status_code==401
def test_change_revokes(env):
    c,p=env; reg(c); h=headers(c); h2=headers(c); new='another good password'; assert c.post('/api/v1/auth/change-password',headers=h,json=dict(old_password='correct horse battery',new_password=new)).status_code==200; assert c.get('/api/v1/auth/me',headers=h2).status_code==401; assert login(c,password=new).status_code==200
def test_reset_single_use(env):
    c,p=env; reg(c); h=headers(c); t=issue_reset(p,'a@example.com'); body=dict(token=t,new_password='another good password'); assert c.post('/api/v1/auth/reset-password',json=body).status_code==200; assert c.post('/api/v1/auth/reset-password',json=body).status_code==400; assert c.get('/api/v1/auth/me',headers=h).status_code==401
    assert login(c,password=body['new_password']).status_code==200
def test_rate_limit(env):
    c,p=env
    for i in range(10): assert login(c).status_code==401
    assert login(c).status_code==429
def test_no_cache(env): assert env[0].get('/api/v1/auth/me').headers['cache-control']=='no-store'


def test_browser_sessions_are_isolated_by_role_in_one_browser(tmp_path):
    app = create_app(tmp_path/'multi-role.sqlite3')
    with TestClient(app, base_url="http://testserver") as c:
        assert reg(c, "coach", "coach-tabs@example.com").status_code == 201
        assert reg(c, "student", "student-tabs@example.com").status_code == 201
        origin = {"Origin": "http://testserver"}
        coach = c.post("/api/v1/auth/browser-login",
                       headers=origin,
                       json={"email":"coach-tabs@example.com","password":"correct horse battery","role":"coach"})
        assert coach.status_code == 200
        student = c.post("/api/v1/auth/browser-login",
                         headers=origin,
                         json={"email":"student-tabs@example.com","password":"correct horse battery","role":"student"})
        assert student.status_code == 200
        cookies = c.cookies
        assert "gf_coach_session" in cookies and "gf_student_session" in cookies
        coach_me = c.get("/api/v1/auth/me", headers={"X-GrowFit-Role":"coach"})
        student_me = c.get("/api/v1/auth/me", headers={"X-GrowFit-Role":"student"})
        assert coach_me.status_code == 200 and coach_me.json()["role"] == "coach"
        assert student_me.status_code == 200 and student_me.json()["role"] == "student"
        coach_page = c.get("/coach.html")
        student_page = c.get("/student.html")
        assert coach_page.status_code == 200 and '"role": "coach"' in coach_page.text
        assert student_page.status_code == 200 and '"role": "student"' in student_page.text
        privacy_page = c.get("/privacy.html")
        assert privacy_page.status_code == 200 and "window.GF_SERVER=" in privacy_page.text
        logout = c.post("/api/v1/auth/logout", headers={"X-GrowFit-Role":"student", **origin})
        assert logout.status_code == 200
        assert c.get("/api/v1/auth/me", headers={"X-GrowFit-Role":"coach"}).status_code == 200
        assert c.get("/api/v1/auth/me", headers={"X-GrowFit-Role":"student"}).status_code == 401
        assert c.get("/coach.html").status_code == 200
        assert c.get("/student.html", follow_redirects=False).headers["location"] == "/login.html?role=student"


def test_browser_login_accepts_dynamic_codespaces_origin_from_forwarded_headers(tmp_path, monkeypatch):
    monkeypatch.delenv("CODESPACE_NAME", raising=False)
    monkeypatch.setenv("GROWFIT_TRUSTED_PROXY_IPS", "127.0.0.1")
    app = create_app(tmp_path/'codespaces-origin.sqlite3')
    with TestClient(app, base_url="http://127.0.0.1:8010", client=('127.0.0.1', 50000)) as c:
        assert reg(c, "coach", "codespaces-origin@example.com").status_code == 201
        public_host = "growfit-dynamic-8010.app.github.dev"
        headers = {
            "Origin": f"https://{public_host}",
            "X-Forwarded-Host": public_host,
            "X-Forwarded-Proto": "https",
        }
        response = c.post(
            "/api/v1/auth/browser-login",
            headers=headers,
            json={"email":"codespaces-origin@example.com", "password":"correct horse battery", "role":"coach"},
        )
        assert response.status_code == 200, response.text
        assert "Secure" in response.headers.get("set-cookie", "")


def test_codespaces_rejects_unverified_host_when_forwarded_proto_is_missing(tmp_path, monkeypatch):
    monkeypatch.delenv("CODESPACE_NAME", raising=False)
    monkeypatch.setenv("CODESPACES", "true")
    monkeypatch.delenv("GROWFIT_TRUST_PROXY_HEADERS", raising=False)
    app = create_app(tmp_path/'codespaces-default-https.sqlite3')
    with TestClient(app, base_url="http://127.0.0.1:8010") as c:
        assert reg(c, "coach", "codespaces-no-proto@example.com").status_code == 201
        public_host = "another-dynamic-name-8010.app.github.dev"
        response = c.post(
            "/api/v1/auth/browser-login",
            headers={
                "Origin": f"https://{public_host}",
                "X-Forwarded-Host": public_host,
            },
            json={"email":"codespaces-no-proto@example.com", "password":"correct horse battery", "role":"coach"},
        )
        assert response.status_code == 403
        assert "set-cookie" not in response.headers


def test_browser_login_rejects_foreign_origin_even_when_proxy_headers_are_present(tmp_path, monkeypatch):
    monkeypatch.delenv("CODESPACE_NAME", raising=False)
    monkeypatch.setenv("GROWFIT_TRUSTED_PROXY_IPS", "127.0.0.1")
    app = create_app(tmp_path/'foreign-origin.sqlite3')
    with TestClient(app, base_url="http://127.0.0.1:8010", client=('127.0.0.1', 50000)) as c:
        assert reg(c, "coach", "foreign-origin@example.com").status_code == 201
        response = c.post(
            "/api/v1/auth/browser-login",
            headers={
                "Origin": "https://attacker.example",
                "X-Forwarded-Host": "growfit-dynamic-8010.app.github.dev",
                "X-Forwarded-Proto": "https",
            },
            json={"email":"foreign-origin@example.com", "password":"correct horse battery", "role":"coach"},
        )
        assert response.status_code == 403
        assert response.json()["detail"] == "Origin rejected"


def test_cookie_mutation_accepts_current_forwarded_codespaces_origin(tmp_path, monkeypatch):
    monkeypatch.delenv("CODESPACE_NAME", raising=False)
    monkeypatch.setenv("GROWFIT_TRUSTED_PROXY_IPS", "127.0.0.1")
    app = create_app(tmp_path/'codespaces-mutation.sqlite3')
    with TestClient(app, base_url="https://127.0.0.1:8010", client=('127.0.0.1', 50000)) as c:
        assert reg(c, "student", "codespaces-student@example.com").status_code == 201
        public_host = "new-dynamic-name-8010.app.github.dev"
        headers = {
            "Origin": f"https://{public_host}",
            "X-Forwarded-Host": public_host,
            "X-Forwarded-Proto": "https",
        }
        login_response = c.post(
            "/api/v1/auth/browser-login",
            headers=headers,
            json={"email":"codespaces-student@example.com", "password":"correct horse battery", "role":"student"},
        )
        assert login_response.status_code == 200, login_response.text
        updated = c.patch(
            "/api/v1/auth/profile",
            headers={**headers, "X-GrowFit-Role":"student"},
            json={"first_name":"مینا", "last_name":"رضایی", "phone":"09123456789", "gender":"female"},
        )
        assert updated.status_code == 200, updated.text


def test_browser_login_routes_by_saved_role_even_if_ui_preselection_is_stale(tmp_path):
    app = create_app(tmp_path/'role-routing.sqlite3')
    with TestClient(app, base_url="http://testserver") as c:
        assert reg(c, "student", "student-role@example.com").status_code == 201
        response = c.post(
            "/api/v1/auth/browser-login",
            headers={"Origin":"http://testserver"},
            json={"email":"student-role@example.com","password":"correct horse battery","role":"coach"}
        )
        assert response.status_code == 200
        assert response.json()["role"] == "student"
        assert "gf_student_session" in response.cookies


def test_codespaces_exact_env_origin_with_internal_proxy(tmp_path, monkeypatch):
    monkeypatch.setenv('CODESPACE_NAME','dynamic-growfit-test')
    monkeypatch.setenv('GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN','app.github.dev')
    monkeypatch.setenv('GROWFIT_PORT','8010')
    expected='https://dynamic-growfit-test-8010.app.github.dev'
    with TestClient(create_app(tmp_path/'env-origin.sqlite'), base_url='http://127.0.0.1:8010') as c:
        for role in ('coach','student'):
            email=role+'@example.com'
            headers={'Origin':expected,'Host':'localhost:8010','X-Forwarded-Proto':'http'}
            payload=dict(email=email,password='correct horse battery',role=role,first_name='آرمان',last_name='آزادی',phone='09121234567',gender='male',privacy_consent=True)
            rejected=c.post('/api/v1/auth/register',headers={**headers,'Origin':'https://other-8010.app.github.dev','X-Forwarded-Host':'other-8010.app.github.dev'},json=payload)
            assert rejected.status_code==403
            assert c.post('/api/v1/auth/register',headers=headers,json=payload).status_code==201
            login=c.post('/api/v1/auth/browser-login',headers=headers,json=dict(email=email,password=payload['password'],role=role))
            assert login.status_code==200, login.text
            assert 'Secure' in login.headers['set-cookie']
            assert c.patch('/api/v1/auth/profile',headers={**headers,'X-GrowFit-Role':role,'Cookie':f'gf_{role}_session='+login.cookies[f'gf_{role}_session']},json=dict(first_name='آرمان',last_name='آزادی',phone='09121234567',gender='male')).status_code==200
            assert c.post('/api/v1/auth/browser-login',headers={**headers,'Origin':'https://other-8010.app.github.dev','X-Forwarded-Host':'other-8010.app.github.dev'},json=dict(email=email,password=payload['password'],role=role)).status_code==403


def test_v3_codespaces_rewritten_browser_origin(tmp_path, monkeypatch):
    monkeypatch.setenv('GROWFIT_TRUSTED_PROXY_IPS', '127.0.0.1')
    monkeypatch.setenv('CODESPACE_NAME', 'growfit-v3-test')
    monkeypatch.setenv('GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN', 'app.github.dev')
    monkeypatch.setenv('GROWFIT_PORT', '8010')
    public = 'https://growfit-v3-test-8010.app.github.dev'
    with TestClient(create_app(tmp_path/'v3.sqlite'), base_url=public, client=('127.0.0.1', 50000)) as c:
        h = {'Origin':'http://localhost:8010','Sec-Fetch-Site':'same-origin','X-Forwarded-Proto':'http'}
        for role in ('coach', 'student'):
            email = role+'@v3.example.com'
            payload = dict(email=email,password='correct horse battery',role=role,first_name='آرمان',last_name='آزادی',phone='09121234567',gender='male',privacy_consent=True)
            assert c.post('/api/v1/auth/register',headers=h,json=payload).status_code == 201
            login_body = dict(email=email,password=payload['password'],role=role)
            for bad in ({**h,'Sec-Fetch-Site':'cross-site'}, {**h,'Sec-Fetch-Site':'same-site'}, {**h,'Origin':'http://localhost:8011'}, {**h,'Origin':'https://other.app.github.dev'}, {**h,'Sec-Fetch-Site':''}):
                r = c.post('/api/v1/auth/browser-login',headers=bad,json=login_body)
                assert r.status_code == 403, r.text
            r = c.post('/api/v1/auth/browser-login',headers=h,json=login_body)
            assert r.status_code == 200, r.text
            assert 'Secure' in r.headers['set-cookie']
            r = c.patch('/api/v1/auth/profile',headers={**h,'X-GrowFit-Role':role},json=dict(first_name='آرمان',last_name='آزادی',phone='09121234567',gender='male'))
            assert r.status_code == 200, r.text


def test_login_rejects_identity_change_during_password_verification(env, monkeypatch):
    import auth
    c,p=env
    assert reg(c).status_code==201
    original=auth.verify
    def verify_and_change(password, stored):
        result=original(password,stored)
        with connect(p) as db:
            db.execute("UPDATE accounts SET email='changed@example.com' WHERE email='a@example.com'")
            db.commit()
        return result
    monkeypatch.setattr(auth,'verify',verify_and_change)
    assert login(c).status_code==401
    with connect(p) as db:
        assert db.execute('SELECT COUNT(*) FROM sessions').fetchone()[0]==0
