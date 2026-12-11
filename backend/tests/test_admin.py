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

def test_admin_login_uses_dummy_hash_for_missing_and_disabled_accounts(tmp_path, monkeypatch):
    import admin as admin_module
    from auth import DUMMY

    client, path, _ = next(setup(tmp_path))
    checked_hashes = []
    original_verify = admin_module.verify

    def capture_verify(password, stored_hash):
        checked_hashes.append(stored_hash)
        return original_verify(password, stored_hash)

    monkeypatch.setattr(admin_module, 'verify', capture_verify)

    missing = client.post('/api/v1/admin/login', json={
        'email': 'missing@growfit.test',
        'password': 'incorrect password',
    })
    assert missing.status_code == 401

    with connect(path) as db:
        db.execute(
            'UPDATE admin_accounts SET disabled_at=CURRENT_TIMESTAMP WHERE email=?',
            ('root@growfit.test',),
        )
        db.commit()

    disabled = client.post('/api/v1/admin/login', json={
        'email': 'root@growfit.test',
        'password': 'incorrect password',
    })
    assert disabled.status_code == 401
    assert missing.json() == disabled.json()
    assert checked_hashes == [DUMMY, DUMMY]


def test_admin_login_successes_do_not_consume_failure_budget(tmp_path, monkeypatch):
    import admin as admin_module

    client, path, _ = next(setup(tmp_path))
    monkeypatch.setattr(admin_module, 'verify', lambda password, stored_hash: True)
    for _ in range(12):
        response = client.post('/api/v1/admin/login', json={
            'email': 'root@growfit.test',
            'password': 'a very strong admin password',
        })
        assert response.status_code == 200, response.text

    with connect(path) as db:
        rows = db.execute(
            "SELECT scope FROM auth_limits WHERE scope LIKE 'admin-login-failed-%'"
        ).fetchall()
    assert rows == []


def test_admin_login_success_release_does_not_decrement_new_window(tmp_path, monkeypatch):
    import admin as admin_module

    client, path, _ = next(setup(tmp_path))
    scopes = admin_module._admin_login_scopes('root@growfit.test', 'test-peer')
    real_time = admin_module.time.time
    old_reservation = admin_module._reserve_admin_login_attempt(path, scopes)

    # Simulate the original 15-minute window expiring while a request is in flight.
    with connect(path) as db:
        db.execute(
            "UPDATE auth_limits SET reset_at=? WHERE scope LIKE 'admin-login-failed-%'",
            (int(real_time()) - 1,),
        )
        db.commit()

    monkeypatch.setattr(admin_module.time, 'time', lambda: real_time() + 901)
    new_reservation = admin_module._reserve_admin_login_attempt(path, scopes)
    admin_module._release_admin_login_attempt(path, old_reservation)

    with connect(path) as db:
        rows = db.execute(
            "SELECT attempts,reset_at FROM auth_limits WHERE scope LIKE 'admin-login-failed-%'"
        ).fetchall()
    assert len(rows) == 2
    assert all(attempts == 1 and reset_at > 1 for attempts, reset_at in rows)

    admin_module._release_admin_login_attempt(path, new_reservation)
    with connect(path) as db:
        rows = db.execute(
            "SELECT scope FROM auth_limits WHERE scope LIKE 'admin-login-failed-%'"
        ).fetchall()
    assert rows == []


def test_admin_login_failure_budget_is_per_ip_across_accounts(tmp_path, monkeypatch):
    import admin as admin_module

    client, path, _ = next(setup(tmp_path))
    monkeypatch.setattr(admin_module, 'verify', lambda password, stored_hash: False)

    for index in range(10):
        response = client.post('/api/v1/admin/login', json={
            'email': f'missing-{index}@growfit.test',
            'password': 'wrong password',
        })
        assert response.status_code == 401

    blocked = client.post('/api/v1/admin/login', json={
        'email': 'another-missing@growfit.test',
        'password': 'wrong password',
    })
    assert blocked.status_code == 429


def test_admin_login_failure_budget_is_per_account_across_ips(tmp_path, monkeypatch):
    import admin as admin_module

    monkeypatch.setattr(admin_module, 'verify', lambda password, stored_hash: False)
    path = tmp_path / 'admin-rate-limit.sqlite'
    with TestClient(
        create_app(path),
        client=('198.51.100.10', 10001),
    ) as first:
        with connect(path) as db:
            db.execute(
                'INSERT INTO admin_accounts(id,email,password_hash) VALUES(?,?,?)',
                (
                    str(uuid.uuid4()),
                    'root@growfit.test',
                    password_hash('a very strong admin password'),
                ),
            )
            db.commit()

        with TestClient(
            create_app(path),
            client=('198.51.100.11', 10002),
        ) as second:
            for _ in range(5):
                response = first.post('/api/v1/admin/login', json={
                    'email': 'root@growfit.test',
                    'password': 'wrong password',
                })
                assert response.status_code == 401

                response = second.post('/api/v1/admin/login', json={
                    'email': 'root@growfit.test',
                    'password': 'wrong password',
                })
                assert response.status_code == 401

            blocked = first.post('/api/v1/admin/login', json={
                'email': 'root@growfit.test',
                'password': 'a very strong admin password',
            })
            assert blocked.status_code == 429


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
