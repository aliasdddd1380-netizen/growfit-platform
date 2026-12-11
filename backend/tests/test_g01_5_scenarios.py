"""G01.5 extra integration scenarios; temporary DB via client fixture."""
from test_integration import client, account, ORIGIN

PLAN={'id':'p','title':'QA','days':['Day 1'],'weeks':[[{'ex':[{'id':'e','name':'Squat','sets':3}]}]]}

def linked(c, accept=True):
    coach=account(c,'coach','g015-coach@example.com').json()['id']
    student=account(c,'student','g015-student@example.com').json()['id']
    h={**ORIGIN,'X-GrowFit-Role':'coach','X-GrowFit-Owner':coach}
    s={**ORIGIN,'X-GrowFit-Role':'student','X-GrowFit-Owner':student}
    assert c.post('/api/v1/links/invite',headers=h,json={'email':'g015-student@example.com'}).status_code==202
    if accept:
        assert c.post(f'/api/v1/links/{coach}/{student}/decision',headers=s,json={'accept':True}).status_code==200
    return coach,student,h,s,{'student_id':student,'title':'QA','plan':PLAN}

def test_pending_invitation_cannot_receive_plan(client):
    _,_,h,s,body=linked(client,False)
    assert client.get('/api/v1/training-plans/recipients',headers=h).json()==[]
    assert client.post('/api/v1/training-plans/send',headers=h,json=body).status_code==404
    assert client.get('/api/v1/training-plans/received',headers=s).json()==[]

def test_retry_after_lost_response_should_not_duplicate_delivery(client):
    # An explicit operation ID identifies a single action across retries.
    _,_,h,s,body=linked(client)
    body={**body,'operation_id':'95dcbb15-c2ce-4504-9b06-fdb2eb5f82fb'}
    first=client.post('/api/v1/training-plans/send',headers=h,json=body)
    retry=client.post('/api/v1/training-plans/send',headers=h,json=body)
    assert first.status_code==201 and retry.status_code==200
    assert first.json()['id']==retry.json()['id']
    inbox=client.get('/api/v1/training-plans/received',headers=s).json()
    assert len(inbox)==1


def test_operation_id_cannot_be_reused_for_changed_plan(client):
    _,_,h,s,body=linked(client)
    body={**body,'operation_id':'95dcbb15-c2ce-4504-9b06-fdb2eb5f82fb'}
    assert client.post('/api/v1/training-plans/send',headers=h,json=body).status_code==201
    assert client.post('/api/v1/training-plans/send',headers=h,json={**body,'title':'Different'}).status_code==409
    assert len(client.get('/api/v1/training-plans/received',headers=s).json())==1


def test_new_operation_id_allows_intentional_resend(client):
    _,_,h,s,body=linked(client)
    first=client.post('/api/v1/training-plans/send',headers=h,json={**body,'operation_id':'95dcbb15-c2ce-4504-9b06-fdb2eb5f82fb'})
    second=client.post('/api/v1/training-plans/send',headers=h,json={**body,'operation_id':'85dcbb15-c2ce-4504-9b06-fdb2eb5f82fb'})
    assert first.status_code==second.status_code==201
    assert first.json()['id']!=second.json()['id']
    assert len(client.get('/api/v1/training-plans/received',headers=s).json())==2


def test_revoked_link_rejects_send_and_seen(client):
    coach,student,h,s,body=linked(client)
    sent=client.post('/api/v1/training-plans/send',headers=h,json=body)
    assert sent.status_code==201
    assert client.post(f'/api/v1/links/{coach}/{student}/revoke',headers=h).status_code==200
    assert client.post('/api/v1/training-plans/send',headers=h,json=body).status_code==404
    assert client.post(f'/api/v1/training-plans/{sent.json()["id"]}/seen',headers=s).status_code==404
    assert client.get('/api/v1/training-plans/received',headers=s).json()==[]

def test_history_retention_after_25_updates(client):
    owner=account(client,'coach','g015-history@example.com').json()['id']
    h={**ORIGIN,'X-GrowFit-Role':'coach','X-GrowFit-Owner':owner}
    for n in range(25):
        r=client.put('/api/v1/workspace',headers=h,json={'revision':n,'data':{'role':'coach','student':{'name':str(n)},'clients':[]}})
        assert r.status_code==200 and r.json()['revision']==n+1
    history=client.get('/api/v1/workspace/history',headers=h).json()
    assert [r['revision'] for r in history]==list(range(24,4,-1))
    assert client.get('/api/v1/workspace/history/4',headers=h).status_code==404
    assert client.get('/api/v1/workspace/history/5',headers=h).json()['data']['student']['name']=='4'


def test_concurrent_retry_same_operation_creates_single_delivery(client):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from uuid import uuid4

    _, _, h, s, body = linked(client)
    body = {**body, "operation_id": str(uuid4())}
    barrier = Barrier(2)

    def send():
        barrier.wait(timeout=10)
        return client.post(
            "/api/v1/training-plans/send",
            headers=h,
            json=body
        )

    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(send) for _ in range(2)]
        responses = [f.result(timeout=20) for f in futures]

    assert sorted(r.status_code for r in responses) == [200, 201]
    assert len({r.json()["id"] for r in responses}) == 1

    inbox = client.get(
        "/api/v1/training-plans/received",
        headers=s
    ).json()

    assert len(inbox) == 1
