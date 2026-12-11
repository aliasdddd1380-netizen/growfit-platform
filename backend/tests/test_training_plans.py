from test_integration import client, account, ORIGIN, PASS

def login(c,email,role):
    r=c.post('/api/v1/auth/browser-login',headers=ORIGIN,json={'email':email,'password':PASS,'role':role})
    assert r.status_code==200,r.text
    return r.json()

def test_coach_can_send_plan_to_accepted_student_and_student_can_view_it(client):
    coach=account(client,'coach','plan-coach@example.com').json()['id']
    sid=account(client,'student','plan-student@example.com').json()['id']
    login(client,'plan-coach@example.com','coach')
    assert client.get('/api/v1/training-plans/recipients').json()==[]
    assert client.post('/api/v1/links/invite',headers=ORIGIN,json={'email':'plan-student@example.com'}).status_code==202
    login(client,'plan-student@example.com','student')
    assert client.post(f'/api/v1/links/{coach}/{sid}/decision',headers=ORIGIN,json={'accept':True}).status_code==200
    login(client,'plan-coach@example.com','coach')
    recipients=client.get('/api/v1/training-plans/recipients').json()
    assert len(recipients)==1 and recipients[0]['id']==sid
    plan={'training':{'id':'plan-1','title':'برنامه قدرتی','days':['روز اول'],'weeks':[[{'ex':[{'id':'ex-1','name':'اسکوات','sets':3,'reps':12}]}]]},'sport':'body'}
    sent=client.post('/api/v1/training-plans/send',headers=ORIGIN,json={'student_id':sid,'title':'برنامه قدرتی','plan':plan})
    assert sent.status_code==201,sent.text
    pid=sent.json()['id']
    # Coach cannot read the student's inbox.
    assert client.get('/api/v1/training-plans/received',headers=ORIGIN).status_code==403
    login(client,'plan-student@example.com','student')
    inbox=client.get('/api/v1/training-plans/received',headers=ORIGIN)
    assert inbox.status_code==200 and len(inbox.json())==1
    assert inbox.json()[0]['title']=='برنامه قدرتی'
    assert inbox.json()[0]['plan']==plan and inbox.json()[0]['status']=='sent'
    assert client.post(f'/api/v1/training-plans/{pid}/seen',headers=ORIGIN).status_code==200
    assert client.get('/api/v1/training-plans/received',headers=ORIGIN).json()[0]['status']=='seen'

def test_plan_delivery_requires_active_link_and_correct_roles(client):
    account(client,'coach','only-coach@example.com')
    sid=account(client,'student','only-student@example.com').json()['id']
    login(client,'only-coach@example.com','coach')
    body={'student_id':sid,'title':'Test','plan':{'id':'p','days':['Day 1'],'weeks':[[{'ex':[]}]]}}
    assert client.post('/api/v1/training-plans/send',headers=ORIGIN,json=body).status_code==404
    assert client.get('/api/v1/training-plans/received',headers=ORIGIN).status_code==403
    assert client.post('/api/v1/training-plans/send',headers=ORIGIN,json={**body,'plan':{}}).status_code==422

def test_revoked_coach_student_link_hides_shared_plan(client):
    coach=account(client,'coach','revoke-coach@example.com').json()['id']
    sid=account(client,'student','revoke-student@example.com').json()['id']
    login(client,'revoke-coach@example.com','coach')
    client.post('/api/v1/links/invite',headers=ORIGIN,json={'email':'revoke-student@example.com'})
    login(client,'revoke-student@example.com','student')
    client.post(f'/api/v1/links/{coach}/{sid}/decision',headers=ORIGIN,json={'accept':True})
    login(client,'revoke-coach@example.com','coach')
    sent=client.post('/api/v1/training-plans/send',headers=ORIGIN,json={'student_id':sid,'title':'Plan','plan':{'id':'p','days':['Day 1'],'weeks':[[{'ex':[]}]]}})
    assert sent.status_code==201
    client.post(f'/api/v1/links/{coach}/{sid}/revoke',headers=ORIGIN)
    login(client,'revoke-student@example.com','student')
    assert client.get('/api/v1/training-plans/received',headers=ORIGIN).json()==[]


def test_invalid_plan_is_not_sent_and_inbox_is_owner_scoped(client):
    cid=account(client,'coach','shape-coach@example.com').json()['id']
    sid=account(client,'student','shape-student@example.com').json()['id']
    other=account(client,'student','shape-other@example.com').json()['id']
    login(client,'shape-coach@example.com','coach')
    client.post('/api/v1/links/invite',headers=ORIGIN,json={'email':'shape-student@example.com'})
    login(client,'shape-student@example.com','student')
    assert client.post(f'/api/v1/links/{cid}/{sid}/decision',headers=ORIGIN,json={'accept':True}).status_code==200
    login(client,'shape-coach@example.com','coach')
    headers={**ORIGIN,'X-GrowFit-Role':'coach','X-GrowFit-Owner':cid}
    body={'student_id':sid,'title':'G01'}
    for bad in ({'items':[1]}, {'training':None}, {'id':'p','days':['D'],'weeks':[[{'ex':[None]}]]}, {'id':'p','days':['D'],'weeks':[[]]}):
        assert client.post('/api/v1/training-plans/send',headers=headers,json={**body,'plan':bad}).status_code==422
    good={'training':{'id':'p','title':'G01','days':['D'],'weeks':[[{'ex':[{'id':'e','name':'Squat','sets':3}]}]]},'sport':'body'}
    sent=client.post('/api/v1/training-plans/send',headers=headers,json={**body,'plan':good})
    assert sent.status_code==201
    pid=sent.json()['id']
    login(client,'shape-other@example.com','student')
    other_headers={**ORIGIN,'X-GrowFit-Role':'student','X-GrowFit-Owner':other}
    assert client.get('/api/v1/training-plans/received',headers=other_headers).json()==[]
    assert client.post(f'/api/v1/training-plans/{pid}/seen',headers=other_headers).status_code==404
    login(client,'shape-student@example.com','student')
    assert client.get('/api/v1/training-plans/received',headers={'X-GrowFit-Role':'student','X-GrowFit-Owner':sid}).json()[0]['plan']==good
    assert client.get('/api/v1/training-plans/received',headers={'X-GrowFit-Role':'student','X-GrowFit-Owner':other}).status_code==403
