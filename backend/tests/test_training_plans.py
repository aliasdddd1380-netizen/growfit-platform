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
    plan={'weeks':[{'name':'هفته اول','days':[{'name':'روز اول','exercises':[{'name':'اسکوات','sets':3,'reps':12}]}]}]}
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
    body={'student_id':sid,'title':'Test','plan':{'days':[]}}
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
    sent=client.post('/api/v1/training-plans/send',headers=ORIGIN,json={'student_id':sid,'title':'Plan','plan':{'items':[1]}})
    assert sent.status_code==201
    client.post(f'/api/v1/links/{coach}/{sid}/revoke',headers=ORIGIN)
    login(client,'revoke-student@example.com','student')
    assert client.get('/api/v1/training-plans/received',headers=ORIGIN).json()==[]
