import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from fastapi.testclient import TestClient
from app import create_app
from db import connect

ORIGIN={"Origin":"http://testserver"}
PASS="correct horse battery"

def test_register_requires_explicit_consent(tmp_path):
    with TestClient(create_app(tmp_path/"no-consent.db")) as c:
        r=c.post('/api/v1/auth/register',json={'email':'no@example.com','password':PASS,'role':'student','first_name':'مینا','last_name':'رضایی','phone':'09121234567','gender':'female'})
        assert r.status_code==400

def test_existing_account_is_gated_until_acceptance(tmp_path):
    db=tmp_path/'existing.db'
    with TestClient(create_app(db)) as c:
        # Simulate an account imported from an older version without a consent row.
        from auth import password_hash
        with connect(db) as con:
            con.execute("INSERT INTO accounts(id,email,password_hash,role) VALUES('old','old@example.com',?,'student')",(password_hash(PASS),));con.commit()
        login=c.post('/api/v1/auth/browser-login',headers=ORIGIN,json={'email':'old@example.com','password':PASS,'role':'student'})
        assert login.status_code==200
        assert c.get('/api/v1/workspace',headers={'X-GrowFit-Role':'student'}).status_code==428
        page=c.get('/student.html',follow_redirects=False)
        assert page.status_code==302 and page.headers['location'].startswith('/privacy.html?role=student')
        assert c.get('/api/v1/privacy/status',headers={'X-GrowFit-Role':'student'}).json()['accepted'] is False
        accepted=c.post('/api/v1/privacy/consent',headers={'X-GrowFit-Role':'student',**ORIGIN},json={'accepted':True,'policy_version':'2026-11-27-v1'})
        assert accepted.status_code==200
        assert c.get('/api/v1/workspace',headers={'X-GrowFit-Role':'student'}).status_code==200

def test_export_and_delete_request(tmp_path):
    with TestClient(create_app(tmp_path/'rights.db')) as c:
        r=c.post('/api/v1/auth/register',json={'email':'rights@example.com','password':PASS,'role':'coach','first_name':'آرمان','last_name':'آزادی','phone':'09121234567','gender':'male','privacy_consent':True})
        assert r.status_code==201
        c.post('/api/v1/auth/browser-login',headers=ORIGIN,json={'email':'rights@example.com','password':PASS,'role':'coach'})
        export=c.get('/api/v1/privacy/export',headers={'X-GrowFit-Role':'coach'})
        assert export.status_code==200 and export.json()['account']['email']=='rights@example.com'
        request=c.post('/api/v1/privacy/delete-request',headers={'X-GrowFit-Role':'coach',**ORIGIN},json={'reason':'درخواست کاربر'})
        assert request.status_code==202 and request.json()['status']=='pending'
        status=c.get('/api/v1/privacy/status',headers={'X-GrowFit-Role':'coach'}).json()
        assert status['delete_request_pending'] is True


def test_local_font_and_sports_assets_are_served(tmp_path):
    with TestClient(create_app(tmp_path/"assets.db")) as c:
        for path,ctype in [('/growfit-fonts.css','text/css'),('/gf-persian-regular.ttf','font/ttf'),('/gf-persian-bold.ttf','font/ttf'),('/space-men-strength.webp','image/webp'),('/space-women-fitness.webp','image/webp'),('/space-outdoor-running.webp','image/webp'),('/space-coaching-studio.webp','image/webp'),('/dashboard-men.webp','image/webp'),('/dashboard-women.webp','image/webp'),('/coach-men.webp','image/webp'),('/coach-women.webp','image/webp'),('/profile-completion.js','application/javascript')]:
            r=c.get(path); assert r.status_code==200 and ctype in r.headers.get('content-type','')
        policy=c.get('/privacy.html'); assert policy.status_code==200 and 'مواد ۵۸' in policy.text
        assert 'fonts.googleapis.com' not in policy.text


def test_withdraw_consent_blocks_data_apis(tmp_path):
    with TestClient(create_app(tmp_path/'withdraw.db')) as c:
        c.post('/api/v1/auth/register',json={'email':'withdraw@example.com','password':PASS,'role':'student','first_name':'مینا','last_name':'رضایی','phone':'09121234567','gender':'female','privacy_consent':True})
        c.post('/api/v1/auth/browser-login',headers=ORIGIN,json={'email':'withdraw@example.com','password':PASS,'role':'student'})
        assert c.get('/api/v1/links',headers={'X-GrowFit-Role':'student'}).status_code==200
        assert c.post('/api/v1/privacy/withdraw',headers={'X-GrowFit-Role':'student',**ORIGIN},json={}).status_code==200
        assert c.get('/api/v1/links',headers={'X-GrowFit-Role':'student'}).status_code==428
        assert c.get('/api/v1/privacy/export',headers={'X-GrowFit-Role':'student'}).status_code==200
