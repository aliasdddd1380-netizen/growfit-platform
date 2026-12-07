from test_integration import client,account,ORIGIN
from backup_cli import copy_database
from db import migrate,connect
import pytest

def put(c,revision,role='coach',name='a'):
    return c.put('/api/v1/workspace',headers=ORIGIN,json={'revision':revision,'data':{'role':role,'student':{'name':name},'clients':[],'pin':'secret'}})
def test_revision(client):
    account(client);assert client.get('/api/v1/workspace').json()=={'revision':0,'data':None}
    assert put(client,0).json()=={'revision':1};assert put(client,1).json()=={'revision':1}
    assert put(client,0,name='b').status_code==409
    assert put(client,1,name='b').json()=={'revision':2}
    assert client.get('/api/v1/workspace/history/1').json()['data']['student']['name']=='a'
    assert 'pin' not in client.get('/api/v1/workspace').json()['data']
def test_isolation(client):
    account(client);put(client,0);put(client,1,name='b');account(client,email='other@example.com')
    assert client.get('/api/v1/workspace').json()['revision']==0
    assert client.get('/api/v1/workspace/history/1').status_code==404
    assert put(client,0).status_code==200

def test_auth_and_validation(client):
    assert client.get('/api/v1/workspace').status_code==401
    account(client,'student');assert put(client,0).status_code==422
    assert client.put('/api/v1/workspace',json={}).status_code==403
    assert client.put('/api/v1/workspace',headers=ORIGIN,json={}).status_code==422
    assert put(client,0,'student').status_code==200

def test_backup(tmp_path):
    db=tmp_path/'live.db';bak=tmp_path/'backup.db';restored=tmp_path/'restored.db';migrate(db)
    with connect(db) as c:
        c.execute("INSERT INTO accounts(id,email,password_hash,role) VALUES('a','a@example.invalid','test','coach')");c.commit()
    copy_database(db,bak);copy_database(bak,restored)
    with connect(restored) as c: assert c.execute('SELECT id FROM accounts').fetchall()==[('a',)]
    with pytest.raises(FileExistsError):copy_database(db,bak)


def test_stale_tab_cannot_read_or_overwrite_other_account_workspace(client):
    first=account(client,'coach','first-tab@example.com').json()['id']
    assert put(client,0,name='first').status_code==200
    second=account(client,'coach','second-tab@example.com').json()['id']
    assert put(client,0,name='second').status_code==200
    assert put(client,1,name='second updated').status_code==200
    stale={**ORIGIN,'X-GrowFit-Role':'coach','X-GrowFit-Owner':first}
    for url in ('/api/v1/workspace','/api/v1/workspace/history','/api/v1/workspace/history/1'):
        assert client.get(url,headers=stale).status_code==403
    assert client.put('/api/v1/workspace',headers=stale,json={'revision':2,'data':{'role':'coach','student':{'name':'first stale'},'clients':[]}}).status_code==403
    current={**ORIGIN,'X-GrowFit-Role':'coach','X-GrowFit-Owner':second}
    assert client.get('/api/v1/workspace',headers=current).json()['data']['student']['name']=='second updated'
    assert client.get('/api/v1/workspace/history/1',headers=current).json()['data']['student']['name']=='second'


def test_workspace_and_delivery_survive_app_restart(tmp_path):
    from app import create_app
    from fastapi.testclient import TestClient
    from auth import digest
    from test_integration import PASS
    path=tmp_path/'restart.sqlite3'
    with TestClient(create_app(path)) as c:
        coach=account(c,'coach','restart-coach@example.com').json()['id']
        student=account(c,'student','restart-student@example.com').json()['id']
        h={**ORIGIN,'X-GrowFit-Role':'coach','X-GrowFit-Owner':coach}
        s={**ORIGIN,'X-GrowFit-Role':'student','X-GrowFit-Owner':student}
        assert c.post('/api/v1/links/invite',headers=h,json={'email':'restart-student@example.com'}).status_code==202
        assert c.post(f'/api/v1/links/{coach}/{student}/decision',headers=s,json={'accept':True}).status_code==200
        plan={'id':'p','days':['D'],'weeks':[[{'ex':[]}]]}
        sent=c.post('/api/v1/training-plans/send',headers=h,json={'student_id':student,'title':'Plan','plan':plan})
        assert sent.status_code==201
        pid=sent.json()['id']
        def data(name):
            return {'role':'student','student':{'name':name,'logs':{'0-0':{'fin':True}}},'clients':[]}
        for rev,name in [(0,'old'),(1,'new')]:
            assert c.put('/api/v1/workspace',headers=s,json={'revision':rev,'data':data(name)}).status_code==200
        assert c.put('/api/v1/workspace',headers=s,json={'revision':1,'data':data('stale')}).status_code==409
        cookies=dict(c.cookies)
    with TestClient(create_app(path)) as c:
        c.cookies.update(cookies)
        assert c.get('/api/v1/training-plans/received',headers=s).json()[0]['id']==pid
        assert c.get('/api/v1/workspace',headers=s).json()['data']==data('new')
        assert c.get('/api/v1/workspace/history/1',headers=s).json()['data']==data('old')
        assert c.post('/api/v1/auth/logout',headers=h).status_code==200
        assert c.get('/api/v1/auth/me',headers=s).json()['id']==student
        with connect(path) as db:
            db.execute('UPDATE sessions SET expires_at=0 WHERE token_hash=?',(digest(cookies['gf_student_session']),));db.commit()
        assert c.get('/api/v1/workspace',headers=s).status_code==401
    restored=tmp_path/'restored.sqlite3'
    copy_database(path,restored)
    with TestClient(create_app(restored)) as c:
        assert c.post('/api/v1/auth/browser-login',headers=ORIGIN,json={'email':'restart-student@example.com','password':PASS,'role':'student'}).status_code==200
        assert c.get('/api/v1/workspace',headers=s).json()['data']==data('new')
        assert c.get('/api/v1/training-plans/received',headers=s).json()[0]['id']==pid
