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
