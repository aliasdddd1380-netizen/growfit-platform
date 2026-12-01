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
