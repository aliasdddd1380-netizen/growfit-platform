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
