import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from fastapi.testclient import TestClient
from app import create_app
import pytest

ORIGIN={'Origin':'http://testserver'}
PASS='correct horse battery'
@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(tmp_path/'test.db')) as c: yield c

def account(c,role='coach',email='one@example.com'):
    assert c.post('/api/v1/auth/register',json={'email':email,'password':PASS,'role':role,'first_name':'آرمان','last_name':'آزادی','phone':'09121234567','gender':'female' if role=='student' else 'male','privacy_consent':True}).status_code==201
    r=c.post('/api/v1/auth/browser-login',headers=ORIGIN,json={'email':email,'password':PASS});assert r.status_code==200
    return r

def backup(role='coach',clients=None): return {'app':'fitplan','kind':'backup','data':{'role':role,'pin':'old-secret-hash','student':{},'clients':clients or []}}

def test_protected_pages(client):
    for name in ['coach.html','student.html','migration.html']:
        assert client.get('/'+name,follow_redirects=False).headers['location']=='/login.html'
    assert 'GF_SERVER_LOGIN=true' in client.get('/login.html').text
    assert client.get('/source/dist/coach.html').status_code==404

def test_cookie_role(client):
    r=account(client); cookie=r.headers['set-cookie'];assert 'HttpOnly' in cookie and 'SameSite=strict' in cookie and 'access_token' not in r.json()
    assert 'GF_SERVER=' in client.get('/coach.html').text
    assert client.get('/student.html',follow_redirects=False).headers['location']=='/login.html?role=student'
    assert client.get('/coach.html').headers['cache-control']=='no-store'

def test_student_role(client):
    account(client,'student');assert client.get('/coach.html',follow_redirects=False).headers['location']=='/login.html?role=coach'; assert client.get('/student.html').status_code==200


def test_gender_and_role_bootstrap_selects_dashboard_assets(client):
    account(client,'coach','male-coach@example.com')
    coach_page=client.get('/coach.html')
    assert coach_page.status_code==200
    assert '"gender": "male"' in coach_page.text
    assert 'profile-completion.js' in coach_page.text
    assert "coach-men.webp" in coach_page.text

    # A second role-specific cookie can coexist with the coach tab.
    client.post('/api/v1/auth/register',json={'email':'female-student@example.com','password':PASS,'role':'student','first_name':'مینا','last_name':'رضایی','phone':'09121234568','gender':'female','privacy_consent':True})
    student_login=client.post('/api/v1/auth/browser-login',headers=ORIGIN,json={'email':'female-student@example.com','password':PASS,'role':'student'})
    assert student_login.status_code==200
    student_page=client.get('/student.html')
    assert student_page.status_code==200 and '"gender": "female"' in student_page.text
    assert 'dashboard-women.webp' in student_page.text
    assert client.get('/coach.html').status_code==200

def test_cross_origin(client):
    assert client.post('/api/v1/auth/browser-login',json={'email':'x@example.com','password':PASS}).status_code==403
    account(client);assert client.post('/api/v1/migration/snapshot',headers={'Origin':'https://other.example'},json=backup()).status_code==403
    assert client.post('/api/v1/auth/logout').status_code==403

def test_logout(client):
    account(client);assert client.post('/api/v1/auth/logout',headers=ORIGIN).status_code==200;assert client.get('/api/v1/auth/me').status_code==401

def test_snapshot_idempotent(client):
    account(client);b=backup(clients=[{'id':'a','name':'test'}]);r=client.post('/api/v1/migration/snapshot',headers=ORIGIN,json=b);assert r.status_code==201 and r.json()['clients']==1
    k=r.json()['id'];assert not r.json()['duplicate'];assert client.post('/api/v1/migration/snapshot',headers=ORIGIN,json=b).json()['duplicate'];assert len(client.get('/api/v1/migration/snapshots').json())==1
    d=client.get('/api/v1/migration/snapshot/'+k).json()['data'];assert 'pin' not in d and d['clients']==b['data']['clients']

def test_snapshot_isolation(client):
    account(client);k=client.post('/api/v1/migration/snapshot',headers=ORIGIN,json=backup()).json()['id'];account(client,email='two@example.com');assert client.get('/api/v1/migration/snapshots').json()==[];assert client.get('/api/v1/migration/snapshot/'+k).status_code==404

def test_invalid_snapshot(client):
    account(client,'student');assert client.post('/api/v1/migration/snapshot',headers=ORIGIN,json=backup()).status_code==422;assert client.post('/api/v1/migration/snapshot',headers=ORIGIN,json=backup('student',[{'id':'a'}])).status_code==422;assert client.post('/api/v1/migration/snapshot',headers=ORIGIN,json={}).status_code==422

def test_size(client):
    account(client);assert client.post('/api/v1/migration/snapshot',headers=ORIGIN,content=b'x'*(2*1024*1024+1)).status_code==413

def test_no_private_cache_worker(client):
    assert 'fetch' not in client.get('/sw.js').text
    assert client.get('/api/v1/migration/snapshots').status_code==401


def test_legacy_snapshot_preview_apply_merges_without_overwrite(client):
    account(client, 'coach', 'merge-coach@example.com')
    headers = ORIGIN
    current = {
        'role': 'coach',
        'student': {'name': 'Coach profile', 'legacy_note': None},
        'clients': [
            {'id': 'same', 'name': 'Current name', 'plan': None},
            {'id': 'current-only', 'name': 'Existing client'},
        ],
        'classes': [],
    }
    saved = client.put('/api/v1/workspace', headers=headers,
                       json={'revision': 0, 'data': current})
    assert saved.status_code == 200 and saved.json()['revision'] == 1

    legacy = {
        'app': 'fitplan', 'kind': 'backup',
        'data': {
            'role': 'coach', 'pin': 'must-not-import',
            'student': {'legacy_note': 'preserved from old version'},
            'clients': [
                {'id': 'same', 'name': 'Legacy name', 'plan': {'id': 'p1', 'title': 'Old plan'}},
                {'id': 'legacy-only', 'name': 'Legacy client'},
            ],
            'classes': [{'id': 'class-1', 'name': 'Legacy class'}],
        },
    }
    uploaded = client.post('/api/v1/migration/snapshot', headers=headers, json=legacy)
    assert uploaded.status_code == 201
    key = uploaded.json()['id']

    preview = client.get(f'/api/v1/migration/snapshot/{key}/preview').json()
    assert preview['current_revision'] == 1
    assert preview['incoming_clients'] == 2
    assert preview['current_clients'] == 2
    assert preview['result_clients'] == 3
    assert preview['stats']['conflicts'] >= 1

    applied = client.post(f'/api/v1/migration/snapshot/{key}/apply', headers=headers,
                          json={'expected_revision': 1})
    assert applied.status_code == 200
    assert applied.json()['revision'] == 2

    workspace = client.get('/api/v1/workspace').json()
    data = workspace['data']
    assert workspace['revision'] == 2
    assert 'pin' not in data
    assert data['student']['legacy_note'] == 'preserved from old version'
    clients = {row['id']: row for row in data['clients']}
    assert set(clients) == {'same', 'current-only', 'legacy-only'}
    assert clients['same']['name'] == 'Current name'
    assert clients['same']['plan']['title'] == 'Old plan'
    assert data['classes'] == [{'id': 'class-1', 'name': 'Legacy class'}]
    assert client.get('/api/v1/workspace/history/1').json()['data'] == current

    again = client.post(f'/api/v1/migration/snapshot/{key}/apply', headers=headers,
                        json={'expected_revision': 2})
    assert again.status_code == 200 and again.json()['already_imported'] is True
    assert client.get('/api/v1/workspace').json()['revision'] == 2
    rows = client.get('/api/v1/migration/snapshots').json()
    assert len(rows) == 1 and rows[0]['imported'] is True and rows[0]['imported_revision'] == 2


def test_legacy_import_revision_conflict_requires_new_preview(client):
    account(client, 'coach', 'merge-conflict@example.com')
    snap = backup(clients=[{'id': 'old-client', 'name': 'Old'}])
    key = client.post('/api/v1/migration/snapshot', headers=ORIGIN, json=snap).json()['id']
    preview = client.get(f'/api/v1/migration/snapshot/{key}/preview').json()
    assert preview['current_revision'] == 0
    client.put('/api/v1/workspace', headers=ORIGIN,
               json={'revision': 0, 'data': {'role': 'coach', 'student': {}, 'clients': []}})
    stale = client.post(f'/api/v1/migration/snapshot/{key}/apply', headers=ORIGIN,
                        json={'expected_revision': 0})
    assert stale.status_code == 409
    assert client.get('/api/v1/workspace').json()['revision'] == 1


def test_student_legacy_import_rejects_coach_client_records(client):
    account(client, 'student', 'merge-student@example.com')
    bad = backup(role='student', clients=[{'id': 'coach-client'}])
    assert client.post('/api/v1/migration/snapshot', headers=ORIGIN, json=bad).status_code == 422
    good = backup(role='student')
    key = client.post('/api/v1/migration/snapshot', headers=ORIGIN, json=good).json()['id']
    preview = client.get(f'/api/v1/migration/snapshot/{key}/preview').json()
    assert preview['result_clients'] == 0
    done = client.post(f'/api/v1/migration/snapshot/{key}/apply', headers=ORIGIN,
                       json={'expected_revision': 0})
    assert done.status_code == 200
    assert client.get('/api/v1/workspace').json()['data']['clients'] == []


def test_training_plan_ui_assets_are_served_for_both_roles(client):
    coach=account(client,'coach','plan-ui-coach@example.com')
    student=account(client,'student','plan-ui-student@example.com')
    assert 'plan-sharing.js' in client.get('/coach.html').text
    assert 'plan-sharing.js' in client.get('/student.html').text
    asset=client.get('/plan-sharing.js')
    assert asset.status_code==200 and 'training-plans' in asset.text
