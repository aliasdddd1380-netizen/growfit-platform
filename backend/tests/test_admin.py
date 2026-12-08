import sys, uuid
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from fastapi.testclient import TestClient
from app import create_app
from auth import password_hash
from db import connect

def setup(tmp_path):
    path=tmp_path/'admin.sqlite'
    client=TestClient(create_app(path))
    with client:
        with connect(path) as c:
            c.execute('INSERT INTO admin_accounts(id,email,password_hash) VALUES(?,?,?)',
                      (str(uuid.uuid4()),'root@growfit.test',password_hash('a very strong admin password')))
            c.commit()
        login=client.post('/api/v1/admin/login',json={'email':'root@growfit.test','password':'a very strong admin password'})
        assert login.status_code==200
        headers={'Authorization':'Bearer '+login.json()['access_token']}
        yield client,path,headers

def test_admin_auth_and_overview(tmp_path):
    c,p,h=next(setup(tmp_path))
    assert c.get('/api/v1/admin/overview',headers=h).json()=={'total':0,'coaches':0,'students':0,'active':0,'disabled':0}
    assert c.get('/api/v1/admin/overview').status_code==401

def test_admin_account_lifecycle_and_audit(tmp_path):
    c,p,h=next(setup(tmp_path))
    payload={'email':'coach@example.com','password':'initial secure password','role':'coach',
             'first_name':'آرمان','last_name':'آزادی','phone':'09121234567','gender':'male'}
    created=c.post('/api/v1/admin/accounts',headers=h,json=payload)
    assert created.status_code==201,created.text
    aid=created.json()['id']
    listed=c.get('/api/v1/admin/accounts?role=coach',headers=h).json()
    assert listed['total']==1 and listed['items'][0]['id']==aid
    changed=c.patch('/api/v1/admin/accounts/'+aid,headers=h,json={'first_name':'سامان'})
    assert changed.status_code==200
    disabled=c.delete('/api/v1/admin/accounts/'+aid,headers=h)
    assert disabled.status_code==200 and disabled.json()['recoverable'] is True
    assert c.post('/api/v1/auth/login',json={'email':'coach@example.com','password':'initial secure password'}).status_code==401
    restored=c.post('/api/v1/admin/accounts/'+aid+'/restore',headers=h)
    assert restored.status_code==200
    reset=c.post('/api/v1/admin/accounts/'+aid+'/reset-password',headers=h,json={'password':'another secure password'})
    assert reset.status_code==200
    assert c.post('/api/v1/auth/login',json={'email':'coach@example.com','password':'another secure password'}).status_code==200
    audit=c.get('/api/v1/admin/audit',headers=h).json()['items']
    assert any(x['action']=='account.create' for x in audit)
    assert any(x['action']=='account.disable' for x in audit)

def test_admin_duplicate_email_is_rejected(tmp_path):
    c,p,h=next(setup(tmp_path))
    body={'email':'same@example.com','password':'initial secure password','role':'student',
          'first_name':'مینا','last_name':'رضایی','phone':'09121234567','gender':'female'}
    assert c.post('/api/v1/admin/accounts',headers=h,json=body).status_code==201
    body['email']='SAME@example.com'
    assert c.post('/api/v1/admin/accounts',headers=h,json=body).status_code==409


def test_permanent_delete_releases_email_and_revokes_sessions(tmp_path):
    c,p,h=next(setup(tmp_path))
    body={'email':'delete@example.com','password':'initial secure password','role':'student',
          'first_name':'مینا','last_name':'رضایی','phone':'09121234567','gender':'female'}
    a=c.post('/api/v1/admin/accounts',headers=h,json=body).json()['id']
    session=c.post('/api/v1/auth/login',json={'email':body['email'],'password':body['password']}).json()['access_token']
    url='/api/v1/admin/accounts/'+a+'/delete-permanently'
    assert c.post(url,json={'confirm':True}).status_code==401
    assert c.post(url,headers=h,json={'confirm':False}).status_code==400
    assert c.post(url,headers=h,json={'confirm':True}).json()=={'status':'deleted','recoverable':False}
    assert c.get('/api/v1/auth/me',headers={'Authorization':'Bearer '+session}).status_code==401
    assert c.get('/api/v1/admin/accounts',headers=h).json()['total']==0
    assert c.post('/api/v1/admin/accounts',headers=h,json=body).status_code==201
    assert any(x['action']=='account.delete_permanently' for x in c.get('/api/v1/admin/audit',headers=h).json()['items'])


def test_permanent_delete_protects_dependent_data(tmp_path):
    c,p,h=next(setup(tmp_path))
    body={'email':'protected@example.com','password':'initial secure password','role':'student',
          'first_name':'مینا','last_name':'رضایی','phone':'09121234567','gender':'female'}
    a=c.post('/api/v1/admin/accounts',headers=h,json=body).json()['id']
    with connect(p) as db:
        db.execute('INSERT INTO private_documents(owner_id,document_id,kind,payload) VALUES(?,?,?,?)',(a,'keep','training_plan','{}'))
        db.commit()
    url='/api/v1/admin/accounts/'+a+'/delete-permanently'
    assert c.post(url,headers=h,json={'confirm':True}).status_code==409
    with connect(p) as db:
        assert db.execute('SELECT count(*) FROM private_documents WHERE owner_id=?',(a,)).fetchone()[0]==1
        assert db.execute('SELECT count(*) FROM accounts WHERE id=?',(a,)).fetchone()[0]==1
        assert not db.execute("SELECT 1 FROM admin_audit_log WHERE action='account.delete_permanently'").fetchone()


def _create_account_and_login(client, admin_headers, email, role='student'):
    payload = {
        'email': email,
        'password': 'initial secure password',
        'role': role,
        'first_name': 'مینا',
        'last_name': 'رضایی',
        'phone': '09121234567',
        'gender': 'female',
    }
    created = client.post('/api/v1/admin/accounts', headers=admin_headers, json=payload)
    assert created.status_code == 201, created.text
    account_id = created.json()['id']
    login = client.post('/api/v1/auth/login', json={
        'email': email,
        'password': payload['password'],
    })
    assert login.status_code == 200, login.text
    token = login.json()['access_token']
    return account_id, payload, {'Authorization': 'Bearer ' + token}


def test_role_change_revokes_existing_user_sessions(tmp_path):
    c, p, h = next(setup(tmp_path))
    account_id, payload, user_headers = _create_account_and_login(
        c, h, 'role-change@example.com', role='student'
    )

    before = c.get('/api/v1/auth/me', headers=user_headers)
    assert before.status_code == 200
    assert before.json()['role'] == 'student'

    changed = c.patch(
        '/api/v1/admin/accounts/' + account_id,
        headers=h,
        json={'role': 'coach'},
    )
    assert changed.status_code == 200, changed.text

    # The bearer token issued before the privilege/role change must be invalid.
    assert c.get('/api/v1/auth/me', headers=user_headers).status_code == 401

    relogin = c.post('/api/v1/auth/login', json={
        'email': payload['email'],
        'password': payload['password'],
    })
    assert relogin.status_code == 200, relogin.text
    fresh_headers = {'Authorization': 'Bearer ' + relogin.json()['access_token']}
    fresh_me = c.get('/api/v1/auth/me', headers=fresh_headers)
    assert fresh_me.status_code == 200
    assert fresh_me.json()['role'] == 'coach'


def test_email_change_revokes_existing_user_sessions(tmp_path):
    c, p, h = next(setup(tmp_path))
    account_id, payload, user_headers = _create_account_and_login(
        c, h, 'old-email@example.com'
    )

    changed = c.patch(
        '/api/v1/admin/accounts/' + account_id,
        headers=h,
        json={'email': 'new-email@example.com'},
    )
    assert changed.status_code == 200, changed.text

    assert c.get('/api/v1/auth/me', headers=user_headers).status_code == 401
    assert c.post('/api/v1/auth/login', json={
        'email': 'old-email@example.com',
        'password': payload['password'],
    }).status_code == 401

    relogin = c.post('/api/v1/auth/login', json={
        'email': 'new-email@example.com',
        'password': payload['password'],
    })
    assert relogin.status_code == 200, relogin.text
    fresh_headers = {'Authorization': 'Bearer ' + relogin.json()['access_token']}
    assert c.get('/api/v1/auth/me', headers=fresh_headers).status_code == 200


def test_non_security_profile_change_keeps_existing_user_session(tmp_path):
    c, p, h = next(setup(tmp_path))
    account_id, payload, user_headers = _create_account_and_login(
        c, h, 'profile-change@example.com'
    )

    changed = c.patch(
        '/api/v1/admin/accounts/' + account_id,
        headers=h,
        json={'first_name': 'سامان'},
    )
    assert changed.status_code == 200, changed.text

    me = c.get('/api/v1/auth/me', headers=user_headers)
    assert me.status_code == 200, me.text
    assert me.json()['first_name'] == 'سامان'
