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



def test_peer_privacy_withdrawal_suspends_shared_access_without_deleting_history(tmp_path):
    from datetime import date
    from auth import PRIVACY_POLICY_VERSION
    from test_integration import account
    path = tmp_path / 'peer-consent.db'
    with TestClient(create_app(path)) as c:
        coach = account(c, 'coach', 'privacy-coach@example.com').json()['id']
        student = account(c, 'student', 'privacy-student@example.com').json()['id']
        ch = {**ORIGIN, 'X-GrowFit-Role': 'coach', 'X-GrowFit-Owner': coach}
        st = {**ORIGIN, 'X-GrowFit-Role': 'student', 'X-GrowFit-Owner': student}
        link = f'/api/v1/links/{coach}/{student}'
        profile = f'/api/v1/athletes/{student}/profile'
        assessments = f'/api/v1/athletes/{student}/assessments'
        plan = {'student_id':student, 'title':'Test plan', 'plan':{'id':'p','days':['D'],'weeks':[[{'ex':[]}]]}}
        assert c.post('/api/v1/links/invite', headers=ch, json={'email':'privacy-student@example.com'}).status_code == 202
        assert c.post(link+'/decision', headers=st, json={'accept':True}).status_code == 200
        assert c.put(f'/api/v1/athletes/me/grants/{coach}',headers=st,json={'scopes':['profile','assessments','assessment_write','messages']}).status_code == 200
        assert c.put('/api/v1/athletes/me/profile',headers=st,json={'revision':0,'name':'Student'}).status_code == 200
        assert c.get(profile,headers=ch).status_code == 200
        assert c.post(assessments,headers=ch,json={'date':date.today().isoformat(),'weight_kg':70}).status_code == 201
        assert c.post(f'/api/v1/messages/{student}',headers=ch,json={'text':'Preserve this message'}).status_code == 201
        sent=c.post('/api/v1/training-plans/send',headers=ch,json=plan)
        assert sent.status_code == 201
        pid=sent.json()['id']
        assert c.post('/api/v1/privacy/withdraw',headers={**st,'X-GrowFit-Owner':coach}).status_code == 403
        assert c.post('/api/v1/privacy/withdraw',headers=st).status_code == 200
        assert c.get(profile,headers=ch).status_code == 404
        assert c.get(assessments,headers=ch).status_code == 404
        assert c.get(f'/api/v1/athletes/{student}/summary',headers=ch).status_code == 404
        assert c.post(assessments,headers=ch,json={'date':date.today().isoformat(),'weight_kg':71}).status_code == 404
        assert c.get('/api/v1/messages/conversations',headers=ch).json() == []
        assert c.get(f'/api/v1/messages/{student}',headers=ch).status_code == 404
        assert c.post(f'/api/v1/messages/{student}',headers=ch,json={'text':'Denied'}).status_code == 404
        assert c.post(f'/api/v1/messages/{student}/read',headers=ch).status_code == 404
        assert c.get('/api/v1/training-plans/recipients',headers=ch).json() == []
        assert c.post('/api/v1/training-plans/send',headers=ch,json=plan).status_code == 404
        assert c.get('/api/v1/privacy/export',headers=st).status_code == 200
        assert c.post('/api/v1/privacy/consent',headers=st,json={'accepted':True,'policy_version':PRIVACY_POLICY_VERSION}).status_code == 200
        assert c.get(profile,headers=ch).status_code == 200
        assert c.get(f'/api/v1/messages/{student}',headers=ch).json()['messages'][0]['text'] == 'Preserve this message'
        assert c.get('/api/v1/training-plans/received',headers=st).json()[0]['id'] == pid
        # Withdraw the other participant; the inbox and acknowledgements must agree.
        assert c.post('/api/v1/privacy/withdraw',headers=ch).status_code == 200
        assert c.get('/api/v1/training-plans/received',headers=st).json() == []
        assert c.post(f'/api/v1/training-plans/{pid}/seen',headers=st).status_code == 404
        assert c.get('/api/v1/messages/conversations',headers=st).json() == []
        assert c.get(f'/api/v1/messages/{coach}',headers=st).status_code == 404
        with connect(path) as db:
            assert db.execute('SELECT status FROM shared_training_plans WHERE id=?',(pid,)).fetchone() == ('sent',)
            assert db.execute('SELECT count(*) FROM athlete_grants').fetchone() == (4,)
            assert db.execute('SELECT count(*) FROM coach_student_messages').fetchone() == (1,)
        assert c.post('/api/v1/privacy/consent',headers=ch,json={'accepted':True,'policy_version':PRIVACY_POLICY_VERSION}).status_code == 200
        assert c.post(f'/api/v1/training-plans/{pid}/seen',headers=st).status_code == 200
        with connect(path) as db:
            db.execute('UPDATE accounts SET disabled_at=CURRENT_TIMESTAMP WHERE id=?',(coach,));db.commit()
        assert c.get('/api/v1/training-plans/received',headers=st).json() == []
        assert c.post(f'/api/v1/training-plans/{pid}/seen',headers=st).status_code == 404


def test_inactive_inviter_cannot_be_accepted_but_can_be_declined(tmp_path):
    from test_integration import account
    path = tmp_path / 'inactive-inviter.db'
    with TestClient(create_app(path)) as c:
        coach = account(c, 'coach', 'inactive-coach@example.com').json()['id']
        student = account(c, 'student', 'inactive-student@example.com').json()['id']
        ch = {**ORIGIN, 'X-GrowFit-Role':'coach', 'X-GrowFit-Owner':coach}
        st = {**ORIGIN, 'X-GrowFit-Role':'student', 'X-GrowFit-Owner':student}
        assert c.post('/api/v1/links/invite',headers=ch,json={'email':'inactive-student@example.com'}).status_code == 202
        with connect(path) as db:
            db.execute('UPDATE accounts SET disabled_at=CURRENT_TIMESTAMP WHERE id=?',(coach,));db.commit()
        endpoint=f'/api/v1/links/{coach}/{student}/decision'
        assert c.post(endpoint,headers=st,json={'accept':True}).status_code == 404
        assert c.post(endpoint,headers=st,json={'accept':False}).json()['status'] == 'revoked'
