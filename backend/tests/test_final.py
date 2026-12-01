from test_integration import client
from db import migrate, connect
from secure_backup import create, restore
from cryptography.fernet import Fernet, InvalidToken
import pytest

def test_headers(client):
    for path in ['/login.html','/api/v1/health','/coach.html']:
        r=client.get(path); assert r.headers['x-frame-options']=='DENY'; assert r.headers['referrer-policy']=='no-referrer'; assert "frame-ancestors 'none'" in r.headers['content-security-policy']; assert r.headers['cache-control']=='no-store'

def test_encrypted_restore(tmp_path):
    db=tmp_path/'live.db'; enc=tmp_path/'backup.enc'; out=tmp_path/'restored.db'; migrate(db)
    with connect(db) as c:
        c.execute("INSERT INTO accounts(id,email,password_hash,role) VALUES('a','a@example.invalid','test','coach')")
        c.execute("INSERT INTO sessions VALUES('hash','a',9999999999)"); c.execute("INSERT INTO password_resets VALUES('reset','a',9999999999)"); c.commit()
    key=Fernet.generate_key(); create(db,enc,key)
    assert b'SQLite format' not in enc.read_bytes()
    with pytest.raises(InvalidToken): restore(enc,out,Fernet.generate_key())
    assert not out.exists(); restore(enc,out,key)
    with connect(out) as c:
        assert c.execute('SELECT id FROM accounts').fetchall()==[('a',)]
        assert c.execute('SELECT COUNT(*) FROM sessions').fetchone()==(0,)
        assert c.execute('SELECT COUNT(*) FROM password_resets').fetchone()==(0,)
    with pytest.raises(FileExistsError): restore(enc,out,key)
    with pytest.raises(FileExistsError): create(db,enc,key)

def test_link_consent(client):
    from test_integration import account, ORIGIN, PASS
    coach=account(client,email='coach@example.com').json()['id']
    student=account(client,'student','student@example.com').json()['id']
    def login(email):
        assert client.post('/api/v1/auth/browser-login',headers=ORIGIN,json={'email':email,'password':PASS}).status_code==200
    path=f'/api/v1/links/{coach}/{student}'
    assert client.post('/api/v1/links/invite',headers=ORIGIN,json={'email':'student@example.com'}).status_code==403
    login('coach@example.com')
    assert client.post('/api/v1/links/invite',headers=ORIGIN,json={'email':'student@example.com'}).status_code==202
    assert client.post(path+'/decision',headers=ORIGIN,json={'accept':True}).status_code==403
    login('student@example.com')
    assert client.get('/api/v1/links').json()[0]['status']=='pending'
    assert client.post(path+'/decision',headers=ORIGIN,json={'accept':True}).json()['status']=='active'
    assert client.post(path+'/revoke',headers=ORIGIN).json()['status']=='revoked'
    assert client.post(path+'/decision',headers=ORIGIN,json={'accept':True}).status_code==404

def test_auto_sync_owner_guard(client):
    from test_integration import account, ORIGIN
    a=account(client).json()['id']; headers={**ORIGIN,'X-GrowFit-Owner':a}
    assert client.get('/api/v1/workspace',headers=headers).status_code==200
    account(client,email='second@example.com')
    assert client.get('/api/v1/workspace',headers=headers).status_code==403
    assert client.put('/api/v1/workspace',headers=headers,json={'revision':0,'data':{'student':{},'clients':[]}}).status_code==403

def test_email_reset_flow(client,monkeypatch):
    from test_integration import account, ORIGIN
    import reset_mail
    sent=[]
    monkeypatch.setattr(reset_mail,'configured',lambda:True)
    monkeypatch.setattr(reset_mail,'send',lambda email,token:sent.append((email,token)))
    account(client,email='reset@example.com')
    for email in ['unknown@example.com','reset@example.com']:
        r=client.post('/api/v1/auth/request-reset',json={'email':email});assert r.status_code==202 and r.json()=={'status':'accepted'}
    assert len(sent)==1 and sent[0][0]=='reset@example.com'
    body={'token':sent[0][1],'new_password':'new secure password 123'}
    assert client.post('/api/v1/auth/reset-password',json=body).status_code==200
    assert client.post('/api/v1/auth/reset-password',json=body).status_code==400
    assert client.get('/api/v1/auth/me').status_code==401


def test_private_messaging_requires_student_consent_and_active_link(client):
    from test_integration import account, ORIGIN, PASS

    coach = account(client, 'coach', 'chat-coach@example.com').json()['id']
    student = account(client, 'student', 'chat-student@example.com').json()['id']
    other = account(client, 'coach', 'chat-other@example.com').json()['id']

    def login(email):
        r = client.post('/api/v1/auth/browser-login', headers=ORIGIN,
                        json={'email': email, 'password': PASS})
        assert r.status_code == 200

    login('chat-coach@example.com')
    assert client.post('/api/v1/links/invite', headers=ORIGIN,
                       json={'email': 'chat-student@example.com'}).status_code == 202
    login('chat-student@example.com')
    assert client.post(f'/api/v1/links/{coach}/{student}/decision', headers=ORIGIN,
                       json={'accept': True}).status_code == 200

    # Active relationship alone does not grant access to private messages.
    assert client.get('/api/v1/messages/conversations').json() == []
    assert client.get(f'/api/v1/messages/{coach}').status_code == 404

    assert client.put(f'/api/v1/athletes/me/grants/{coach}', headers=ORIGIN,
                      json={'scopes': ['messages']}).status_code == 200
    assert client.get('/api/v1/messages/conversations').json()[0]['peer_id'] == coach

    login('chat-coach@example.com')
    assert client.get(f'/api/v1/messages/{student}').status_code == 200
    sent = client.post(f'/api/v1/messages/{student}', headers=ORIGIN,
                       json={'text': 'سلام، برنامه تمرینت را بررسی کردم.'})
    assert sent.status_code == 201 and sent.json()['is_mine'] is True
    assert sent.json()['sender_role'] == 'coach'

    login('chat-student@example.com')
    conv = client.get('/api/v1/messages/conversations').json()
    assert conv[0]['unread_count'] == 1
    history_response = client.get(f'/api/v1/messages/{coach}?limit=1&offset=0').json()
    history = history_response['messages']
    assert len(history) == 1 and history[0]['text'].startswith('سلام')
    assert client.post(f'/api/v1/messages/{coach}/read', headers=ORIGIN).json()['marked_read'] == 1

    reply = client.post(f'/api/v1/messages/{coach}', headers=ORIGIN,
                        json={'text': 'ممنون، دریافت شد.'})
    assert reply.status_code == 201 and reply.json()['is_mine'] is True
    paged = client.get(f'/api/v1/messages/{coach}?limit=1&offset=0').json()
    assert paged['has_more'] is True and len(paged['messages']) == 1
    assert client.post(f'/api/v1/messages/{coach}', headers=ORIGIN,
                       json={'text': '   '}).status_code == 422
    assert client.post(f'/api/v1/messages/{coach}', headers=ORIGIN,
                       json={'text': 'x' * 2001}).status_code == 422

    login('chat-other@example.com')
    assert client.get(f'/api/v1/messages/{student}').status_code == 404

    # Removing only the message grant blocks the thread without revoking the link.
    login('chat-student@example.com')
    assert client.put(f'/api/v1/athletes/me/grants/{coach}', headers=ORIGIN,
                      json={'scopes': []}).status_code == 200
    assert client.get(f'/api/v1/messages/{coach}').status_code == 404
    assert client.get('/api/v1/messages/conversations').json() == []

    # Re-consent reveals the retained history again.
    assert client.put(f'/api/v1/athletes/me/grants/{coach}', headers=ORIGIN,
                      json={'scopes': ['messages']}).status_code == 200
    assert len(client.get(f'/api/v1/messages/{coach}').json()['messages']) == 2

    # Relationship revocation immediately blocks both parties; stored history remains.
    assert client.post(f'/api/v1/links/{coach}/{student}/revoke', headers=ORIGIN).status_code == 200
    assert client.get(f'/api/v1/messages/{coach}').status_code == 404
    login('chat-coach@example.com')
    assert client.get(f'/api/v1/messages/{student}').status_code == 404
    # Re-linking does not silently restore messaging consent, but the archive remains.
    assert client.post('/api/v1/links/invite', headers=ORIGIN,
                       json={'email': 'chat-student@example.com'}).status_code == 202
    login('chat-student@example.com')
    assert client.post(f'/api/v1/links/{coach}/{student}/decision', headers=ORIGIN,
                       json={'accept': True}).status_code == 200
    assert client.get(f'/api/v1/messages/{coach}').status_code == 404
    assert client.put(f'/api/v1/athletes/me/grants/{coach}', headers=ORIGIN,
                      json={'scopes': ['messages']}).status_code == 200
    assert len(client.get(f'/api/v1/messages/{coach}').json()['messages']) == 2


def test_v7_upgrade_preserves_existing_grants(tmp_path, monkeypatch):
    import db
    from db import migrate, connect
    path = tmp_path / 'schema7.sqlite3'
    monkeypatch.setattr(db, 'SCHEMA_VERSION', 7)
    migrate(path)
    with connect(path) as c:
        c.execute("INSERT INTO accounts(id,email,password_hash,role) VALUES('coach','coach@upgrade.invalid','hash','coach')")
        c.execute("INSERT INTO accounts(id,email,password_hash,role) VALUES('student','student@upgrade.invalid','hash','student')")
        c.execute("INSERT INTO coach_student_links(coach_id,student_id,status) VALUES('coach','student','active')")
        c.execute("INSERT INTO athlete_grants(coach_id,student_id,scope) VALUES('coach','student','assessments')")
        c.commit()
    monkeypatch.setattr(db, 'SCHEMA_VERSION', 8)
    migrate(path)
    with connect(path) as c:
        assert c.execute('PRAGMA user_version').fetchone() == (8,)
        assert c.execute('SELECT scope FROM athlete_grants').fetchall() == [('assessments',)]
        c.execute("INSERT INTO athlete_grants(coach_id,student_id,scope) VALUES('coach','student','messages')")
        c.execute("INSERT INTO coach_student_messages(id,coach_id,student_id,sender_id,body) VALUES('m1','coach','student','coach','hello')")
        c.commit()
        assert c.execute('SELECT body FROM coach_student_messages WHERE id=?', ('m1',)).fetchone() == ('hello',)


def test_both_authenticated_panels_link_to_server_messaging(client):
    from test_integration import account
    account(client, 'coach', 'panel-coach@example.com')
    coach = client.get('/coach.html')
    assert coach.status_code == 200 and 'href="/athletes.html?role=${' in coach.text
    account(client, 'student', 'panel-student@example.com')
    student = client.get('/student.html')
    assert student.status_code == 200 and 'href="/athletes.html?role=${' in student.text
