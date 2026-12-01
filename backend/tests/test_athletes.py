from test_integration import client, account, ORIGIN, PASS
from datetime import date
from db import migrate, connect

def login(c,email):
    assert c.post('/api/v1/auth/browser-login',headers=ORIGIN,json={'email':email,'password':PASS}).status_code==200

def test_profile_revision_and_validation(client):
    sid=account(client,'student').json()['id']; path='/api/v1/athletes/'
    assert client.get(path+sid+'/profile').json()=={'revision':0,'data':None}
    p={'revision':0,'name':'ورزشکار','sport':'دویدن','goal':'آمادگی'}
    assert client.put(path+'me/profile',headers=ORIGIN,json=p).json()['revision']==1
    assert client.put(path+'me/profile',headers=ORIGIN,json=p).status_code==409
    assert client.put(path+'me/profile',headers=ORIGIN,json={**p,'revision':1,'name':' '}).status_code==422
    assert client.get(path+sid+'/profile').json()['data']['name']=='ورزشکار'
    assert client.put(path+'me/profile',json={**p,'revision':1}).status_code==403
    assert client.put(path+'me/profile',headers={**ORIGIN,'X-GrowFit-Owner':'wrong'},json={**p,'revision':1}).status_code==403

def test_assessment_validation_and_isolation(client):
    sid=account(client,'student').json()['id']; path='/api/v1/athletes/'
    p={'date':date.today().isoformat(),'weight_kg':70}
    res=client.post(path+'me/assessments',headers=ORIGIN,json=p); assert res.status_code==201; aid=res.json()['id']
    assert client.post(path+'me/assessments',headers=ORIGIN,json={**p,'weight_kg':-3}).status_code==422
    assert client.post(path+'me/assessments',headers=ORIGIN,json={'date':'2999-01-01','weight_kg':50}).status_code==422
    assert client.post(path+'me/assessments',headers=ORIGIN,json={'date':p['date']}).status_code==422
    assert len(client.get(path+sid+'/assessments').json())==1
    account(client,'student','second@example.com'); assert client.get(path+sid+'/assessments').status_code==404
    assert client.delete(path+'me/assessments/'+aid,headers=ORIGIN).status_code==404
    login(client,'one@example.com'); assert client.delete(path+'me/assessments/'+aid,headers=ORIGIN).status_code==200
    assert client.get(path+sid+'/assessments').json()==[]

def test_coach_consent_scopes_and_reinvite(client):
    path='/api/v1/athletes/'; coach=account(client,'coach','coach@example.com').json()['id']; sid=account(client,'student','student@example.com').json()['id']
    assert client.put(path+'me/profile',headers=ORIGIN,json={'revision':0,'name':'S'}).status_code==200
    assert client.post(path+'me/assessments',headers=ORIGIN,json={'date':date.today().isoformat(),'weight_kg':75}).status_code==201
    link=f'/api/v1/links/{coach}/{sid}'
    login(client,'coach@example.com'); assert client.get(path+sid+'/profile').status_code==404
    assert client.put(path+'me/profile',headers=ORIGIN,json={'revision':0,'name':'C'}).status_code==403
    assert client.post('/api/v1/links/invite',headers=ORIGIN,json={'email':'student@example.com'}).status_code==202
    assert client.get(path+'connections').json()[0]['status']=='pending'
    login(client,'student@example.com'); assert client.get(path+'connections').json()[0]['status']=='pending'
    assert client.put(path+'me/grants/'+coach,headers=ORIGIN,json={'scopes':['profile']}).status_code==404
    assert client.post(link+'/decision',headers=ORIGIN,json={'accept':True}).status_code==200
    login(client,'coach@example.com'); assert client.get(path+sid+'/profile').status_code==404
    login(client,'student@example.com'); assert client.put(path+'me/grants/'+coach,headers=ORIGIN,json={'scopes':['profile']}).status_code==200
    login(client,'coach@example.com'); assert client.get(path+sid+'/profile').json()['data']['name']=='S'; assert client.get(path+sid+'/assessments').status_code==404
    login(client,'student@example.com'); assert client.put(path+'me/grants/'+coach,headers=ORIGIN,json={'scopes':['assessments']}).status_code==200
    login(client,'coach@example.com'); assert client.get(path+sid+'/profile').status_code==404; assert len(client.get(path+sid+'/assessments').json())==1
    assert client.post(link+'/revoke',headers=ORIGIN).status_code==200
    assert client.get(path+sid+'/assessments').status_code==404
    assert client.post('/api/v1/links/invite',headers=ORIGIN,json={'email':'student@example.com'}).status_code==202
    login(client,'student@example.com'); assert client.post(link+'/decision',headers=ORIGIN,json={'accept':True}).status_code==200
    assert client.get(path+'connections').json()[0]['scopes']==[]
    login(client,'coach@example.com'); assert client.get(path+sid+'/assessments').status_code==404

def test_athletes_page(client):
    assert client.get('/athletes.html',follow_redirects=False).headers['location']=='/login.html'
    account(client,'student'); r=client.get('/athletes.html'); assert r.status_code==200 and 'GF_SERVER=' in r.text and 'athletes-ui.js' in r.text
    assert client.get('/athletes-ui.js').status_code==200

def test_v3_migration_preserves_data(tmp_path):
    import db
    p=tmp_path/'old.db'
    with __import__('pytest').MonkeyPatch.context() as m:
        m.setattr(db,'SCHEMA_VERSION',3); migrate(p)
    with connect(p) as c:
        c.execute("INSERT INTO accounts(id,email,password_hash,role) VALUES('s','s@example.invalid','test','student')"); c.execute("INSERT INTO workspaces(owner_id,revision,payload) VALUES('s',1,'{}')"); c.commit()
    migrate(p); migrate(p)
    with connect(p) as c:
        assert c.execute('PRAGMA user_version').fetchone()==(12,)
        assert c.execute('SELECT owner_id,revision,payload FROM workspaces').fetchall()==[('s',1,'{}')]

def test_coach_assessment_requires_explicit_read_and_write_grants(client):
    from test_integration import account, ORIGIN, PASS
    coach=account(client,'coach','author@example.com').json()['id']
    sid=account(client,'student','owner@example.com').json()['id']
    link=f'/api/v1/links/{coach}/{sid}'
    path=f'/api/v1/athletes/{sid}/assessments'
    def login(email):
        assert client.post('/api/v1/auth/browser-login',headers=ORIGIN,json={'email':email,'password':PASS}).status_code==200
    login('author@example.com')
    assert client.post(path,headers=ORIGIN,json={'date':date.today().isoformat(),'weight_kg':71}).status_code==404
    assert client.post('/api/v1/links/invite',headers=ORIGIN,json={'email':'owner@example.com'}).status_code==202
    login('owner@example.com')
    assert client.post(link+'/decision',headers=ORIGIN,json={'accept':True}).status_code==200
    assert client.put(f'/api/v1/athletes/me/grants/{coach}',headers=ORIGIN,json={'scopes':['assessment_write']}).status_code==422
    assert client.put(f'/api/v1/athletes/me/grants/{coach}',headers=ORIGIN,json={'scopes':['assessments']}).status_code==200
    login('author@example.com')
    assert client.post(path,headers=ORIGIN,json={'date':date.today().isoformat(),'weight_kg':71}).status_code==404
    login('owner@example.com')
    assert client.put(f'/api/v1/athletes/me/grants/{coach}',headers=ORIGIN,json={'scopes':['assessments','assessment_write']}).status_code==200
    login('author@example.com')
    created=client.post(path,headers=ORIGIN,json={'date':date.today().isoformat(),'weight_kg':71,'height_cm':170})
    assert created.status_code==201
    assert created.json()['created_by_role']=='coach'
    assert created.json()['created_by_email']=='author@example.com'
    assert created.json()['bmi']==24.6
    rows=client.get(path,headers=ORIGIN).json()
    assert len(rows)==1 and rows[0]['created_by']==coach
    assert client.get(f'/api/v1/athletes/{sid}/summary',headers=ORIGIN).json()['latest']['created_by_role']=='coach'
    login('owner@example.com')
    assert client.get(path,headers=ORIGIN).json()[0]['created_by_email']=='author@example.com'
    assert client.post(path,headers=ORIGIN,json={'date':date.today().isoformat(),'weight_kg':72}).status_code==403
    assert client.post(f'/api/v1/links/{coach}/{sid}/revoke',headers=ORIGIN).status_code==200
    login('author@example.com')
    assert client.post(path,headers=ORIGIN,json={'date':date.today().isoformat(),'weight_kg':72}).status_code==404

def test_coach_can_cancel_pending_invitation(client):
    from test_integration import account, ORIGIN, PASS
    coach=account(client,'coach','pending-coach@example.com').json()['id']
    sid=account(client,'student','pending-student@example.com').json()['id']
    assert client.post('/api/v1/links/invite',headers=ORIGIN,json={'email':'pending-student@example.com'}).status_code==403
    assert client.post('/api/v1/auth/browser-login',headers=ORIGIN,json={'email':'pending-coach@example.com','password':PASS}).status_code==200
    assert client.post('/api/v1/links/invite',headers=ORIGIN,json={'email':'pending-student@example.com'}).status_code==202
    assert client.get('/api/v1/athletes/connections',headers=ORIGIN).json()[0]['status']=='pending'
    assert client.post(f'/api/v1/links/{coach}/{sid}/revoke',headers=ORIGIN).status_code==200
    assert client.get('/api/v1/athletes/connections',headers=ORIGIN).json()==[]

def test_schema7_backfills_assessment_authors(tmp_path,monkeypatch):
    import db
    p=tmp_path/'schema6.db'
    monkeypatch.setattr(db,'SCHEMA_VERSION',6)
    migrate(p)
    with connect(p) as c:
        c.execute("INSERT INTO accounts(id,email,password_hash,role) VALUES('student','s@example.invalid','hash','student')")
        c.execute("INSERT INTO athlete_assessments(id,student_id,payload) VALUES('old-assessment','student','{\"date\":\"2026-01-01\",\"weight_kg\":70}')")
        c.commit()
    monkeypatch.setattr(db,'SCHEMA_VERSION',7)
    migrate(p)
    with connect(p) as c:
        row=c.execute('SELECT created_by,created_by_role FROM athlete_assessments WHERE id=?',('old-assessment',)).fetchone()
        assert row==('student','student')
