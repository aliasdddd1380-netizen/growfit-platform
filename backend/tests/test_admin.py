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


def test_admin_login_rejects_password_changed_during_hash_verification(tmp_path, monkeypatch):
    import admin as admin_module

    client, path, _ = next(setup(tmp_path))
    with connect(path) as db:
        sessions_before = db.execute('SELECT COUNT(*) FROM admin_sessions').fetchone()[0]

    def rotate_password_while_verifying(password, stored_hash):
        # Simulate a concurrent password reset after the login read but before
        # the session-issuing transaction re-checks the account.
        with connect(path) as db:
            db.execute(
                'UPDATE admin_accounts SET password_hash=? WHERE email=?',
                (password_hash('new secure admin password'), 'root@growfit.test'),
            )
            db.commit()
        return True

    monkeypatch.setattr(admin_module, 'verify', rotate_password_while_verifying)
    response = client.post('/api/v1/admin/login', json={
        'email': 'root@growfit.test',
        'password': 'a very strong admin password',
    })

    assert response.status_code == 401
    with connect(path) as db:
        sessions_after = db.execute('SELECT COUNT(*) FROM admin_sessions').fetchone()[0]
    assert sessions_after == sessions_before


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



def test_admin_logout_invalidates_existing_admin_session(tmp_path):
    client, path, headers = next(setup(tmp_path))

    response = client.post('/api/v1/admin/logout', headers=headers)
    assert response.status_code == 200
    assert client.get('/api/v1/admin/me', headers=headers).status_code == 401


def test_admin_session_expiration_is_enforced(tmp_path):
    from auth import digest

    client, path, headers = next(setup(tmp_path))
    token = headers['Authorization'][7:]

    with connect(path) as db:
        db.execute(
            'UPDATE admin_sessions SET expires_at=0 WHERE token_hash=?',
            (digest(token),),
        )
        db.commit()

    assert client.get('/api/v1/admin/me', headers=headers).status_code == 401


def test_disabling_user_account_revokes_existing_session(tmp_path):
    client, path, admin_headers = next(setup(tmp_path))
    account_id, payload, user_headers = _create_account_and_login(
        client, admin_headers, 'disable-revokes@example.com'
    )

    changed = client.patch(
        '/api/v1/admin/accounts/' + account_id,
        headers=admin_headers,
        json={'disabled': True},
    )
    assert changed.status_code == 200, changed.text
    assert client.get('/api/v1/auth/me', headers=user_headers).status_code == 401


def test_regular_user_session_cannot_access_admin_api(tmp_path):
    client, path, admin_headers = next(setup(tmp_path))
    _, _, user_headers = _create_account_and_login(
        client, admin_headers, 'non-admin-access@example.com'
    )

    assert client.get('/api/v1/admin/overview', headers=user_headers).status_code == 401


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

def test_admin_password_reset_invalidates_pending_user_reset_tokens(tmp_path):
    from auth import issue_reset

    client, path, admin_headers = next(setup(tmp_path))
    account_id, payload, _ = _create_account_and_login(
        client, admin_headers, 'reset-token-revoke@example.com'
    )
    pending_token = issue_reset(path, payload['email'])

    changed = client.post(
        '/api/v1/admin/accounts/' + account_id + '/reset-password',
        headers=admin_headers,
        json={'password': 'admin selected secure password'},
    )
    assert changed.status_code == 200, changed.text

    replay = client.post('/api/v1/auth/reset-password', json={
        'token': pending_token,
        'new_password': 'attacker selected secure password',
    })
    assert replay.status_code == 400

    assert client.post('/api/v1/auth/login', json={
        'email': payload['email'],
        'password': 'admin selected secure password',
    }).status_code == 200
    assert client.post('/api/v1/auth/login', json={
        'email': payload['email'],
        'password': 'attacker selected secure password',
    }).status_code == 401

    with connect(path) as db:
        assert db.execute(
            'SELECT count(*) FROM password_resets WHERE account_id=?',
            (account_id,),
        ).fetchone()[0] == 0


def test_role_change_with_existing_relationship_returns_conflict_without_mutation(tmp_path):
    client, path, admin_headers = next(setup(tmp_path))

    def create_account(email, role):
        return client.post('/api/v1/admin/accounts', headers=admin_headers, json={
            'email': email,
            'password': 'initial secure password',
            'role': role,
            'first_name': 'مینا',
            'last_name': 'رضایی',
            'phone': '09121234567',
            'gender': 'female',
        }).json()['id']

    coach_id = create_account('linked-coach@example.com', 'coach')
    student_id = create_account('linked-student@example.com', 'student')

    with connect(path) as db:
        db.execute(
            "INSERT INTO coach_student_links(coach_id,student_id,status) VALUES(?,?,'active')",
            (coach_id, student_id),
        )
        db.commit()

    student_to_coach = client.patch(
        '/api/v1/admin/accounts/' + student_id,
        headers=admin_headers,
        json={'role': 'coach'},
    )
    coach_to_student = client.patch(
        '/api/v1/admin/accounts/' + coach_id,
        headers=admin_headers,
        json={'role': 'student'},
    )

    assert student_to_coach.status_code == 409, student_to_coach.text
    assert coach_to_student.status_code == 409, coach_to_student.text

    with connect(path) as db:
        assert db.execute(
            'SELECT role FROM accounts WHERE id=?', (student_id,)
        ).fetchone()[0] == 'student'
        assert db.execute(
            'SELECT role FROM accounts WHERE id=?', (coach_id,)
        ).fetchone()[0] == 'coach'
        assert db.execute(
            'SELECT status FROM coach_student_links WHERE coach_id=? AND student_id=?',
            (coach_id, student_id),
        ).fetchone()[0] == 'active'


def test_admin_account_update_duplicate_email_returns_conflict_without_mutation(tmp_path):
    client, path, admin_headers = next(setup(tmp_path))
    first_id, _, _ = _create_account_and_login(
        client, admin_headers, 'existing-email@example.com'
    )
    second_id, _, _ = _create_account_and_login(
        client, admin_headers, 'other-email@example.com'
    )

    response = client.patch(
        '/api/v1/admin/accounts/' + second_id,
        headers=admin_headers,
        json={'email': 'EXISTING-EMAIL@example.com'},
    )

    assert response.status_code == 409, response.text
    with connect(path) as db:
        assert db.execute(
            'SELECT email FROM accounts WHERE id=?', (first_id,)
        ).fetchone()[0] == 'existing-email@example.com'
        assert db.execute(
            'SELECT email FROM accounts WHERE id=?', (second_id,)
        ).fetchone()[0] == 'other-email@example.com'



def test_admin_browser_session_cookie_and_origin_protection(tmp_path):
    from admin import ADMIN_COOKIE, ADMIN_COOKIE_PATH
    c,p,h=next(setup(tmp_path))
    credentials={'email':'root@growfit.test','password':'a very strong admin password'}
    endpoint='/api/v1/admin/browser-login'
    assert c.post(endpoint,json=credentials).status_code==403
    assert c.post(endpoint,json=credentials,headers={'Origin':'https://evil.test'}).status_code==403
    with TestClient(create_app(p),base_url='https://testserver') as browser:
        origin={'Origin':'https://testserver','Sec-Fetch-Site':'same-origin'}
        assert browser.post(endpoint,json=credentials,headers={**origin,'Sec-Fetch-Site':'cross-site'}).status_code==403
        response=browser.post(endpoint,json=credentials,headers=origin)
        assert response.status_code==200,response.text
        assert 'access_token' not in response.json()
        cookie=response.headers['set-cookie'].lower()
        for item in ('httponly','secure','samesite=strict','path='+ADMIN_COOKIE_PATH):
            assert item in cookie,cookie
        first_token=browser.cookies.get(ADMIN_COOKIE)
        assert browser.get('/api/v1/admin/me').status_code==200
        assert browser.get('/api/v1/admin/me',headers={'Sec-Fetch-Site':'cross-site'}).status_code==403
        assert browser.post('/api/v1/admin/logout').status_code==403
        assert browser.post('/api/v1/admin/logout',headers={'Origin':'https://evil.test'}).status_code==403
        assert browser.get('/api/v1/admin/me').status_code==200
        assert browser.post(endpoint,json=credentials,headers=origin).status_code==200
        assert c.get('/api/v1/admin/me',headers={'Authorization':'Bearer '+first_token}).status_code==401
        current_token=browser.cookies.get(ADMIN_COOKIE)
        assert browser.post('/api/v1/admin/logout',headers=origin).status_code==200
        assert browser.get('/api/v1/admin/me').status_code==401
        assert c.get('/api/v1/admin/me',headers={'Authorization':'Bearer '+current_token}).status_code==401
        assert c.get('/api/v1/admin/me',headers=h).status_code==200


def test_security_changes_invalidate_user_reset_tokens(tmp_path):
    from auth import issue_reset
    c,p,h=next(setup(tmp_path))
    aid,payload,_=_create_account_and_login(c,h,'old-reset@example.com')
    endpoint='/api/v1/admin/accounts/'+aid
    for changes in ({'email':'new-reset@example.com'},{'role':'coach' if payload['role']=='student' else 'student'}):
        token=issue_reset(p,payload['email'])
        assert c.patch(endpoint,headers=h,json=changes).status_code==200
        assert c.post('/api/v1/auth/reset-password',json={'token':token,'new_password':'a different strong password'}).status_code==400
        payload.update(changes)
    token=issue_reset(p,payload['email'])
    assert c.delete(endpoint,headers=h).status_code==200
    assert c.post(endpoint+'/restore',headers=h).status_code==200
    assert c.post('/api/v1/auth/reset-password',json={'token':token,'new_password':'a different strong password'}).status_code==400
