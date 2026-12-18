"""Restricted GrowFit administration API. Admins are provisioned out-of-band only."""
from __future__ import annotations
import hashlib, json, secrets, sqlite3, time, uuid
from fastapi import APIRouter, HTTPException, Request, Depends, Response
from pydantic import BaseModel, Field
from auth import password_hash, verify, email_key, clean_person_name, iran_mobile, same_browser_origin, external_scheme
from db import connect
from proxy_policy import client_ip

TTL = 4 * 3600
ADMIN_COOKIE = "gf_admin_session"
ADMIN_COOKIE_PATH = "/api/v1/admin"

class AdminLogin(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)

class AccountCreate(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=12, max_length=128)
    role: str
    first_name: str = Field(min_length=2, max_length=60)
    last_name: str = Field(min_length=2, max_length=60)
    phone: str = Field(min_length=10, max_length=16)
    gender: str

class AccountUpdate(BaseModel):
    email: str | None = Field(default=None, min_length=3, max_length=254)
    role: str | None = None
    first_name: str | None = Field(default=None, min_length=2, max_length=60)
    last_name: str | None = Field(default=None, min_length=2, max_length=60)
    phone: str | None = Field(default=None, min_length=10, max_length=16)
    gender: str | None = None
    disabled: bool | None = None

class PermanentDelete(BaseModel):
    confirm: bool = False

class PasswordReset(BaseModel):
    password: str = Field(min_length=12, max_length=128)

def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()

ADMIN_LOGIN_MAX_FAILURES = 10
ADMIN_LOGIN_WINDOW_SECONDS = 900


def _admin_login_scopes(email: str, peer: str) -> tuple[str, str]:
    # Store a digest of the normalized email rather than the email itself.
    return (
        'admin-login-failed-ip:' + digest(peer),
        'admin-login-failed-account:' + digest(email),
    )


def _reserve_admin_login_attempt(path, scopes):
    """Atomically reserve one attempt against both limits before password hashing."""
    now = int(time.time())
    retry_after = 0
    reservations = []
    with connect(path) as c:
        c.execute('BEGIN IMMEDIATE')
        c.execute('DELETE FROM auth_limits WHERE reset_at<=?', (now,))
        for scope in scopes:
            row = c.execute(
                'SELECT attempts,reset_at FROM auth_limits WHERE scope=?',
                (scope,),
            ).fetchone()
            if row and row[0] >= ADMIN_LOGIN_MAX_FAILURES:
                retry_after = max(retry_after, row[1] - now)
            reservations.append((scope, row[1] if row else now + ADMIN_LOGIN_WINDOW_SECONDS))

        if retry_after:
            c.rollback()
        else:
            for scope, window_end in reservations:
                c.execute(
                    'INSERT INTO auth_limits(scope,attempts,reset_at) VALUES(?,1,?) '
                    'ON CONFLICT(scope) DO UPDATE SET attempts=attempts+1',
                    (scope, window_end),
                )
            c.commit()

    if retry_after > 0:
        raise HTTPException(
            429,
            'Try again later',
            headers={'Retry-After': str(retry_after)},
        )
    return tuple(reservations)


def _release_admin_login_attempt(path, reservations):
    """Release only this successful request's reservation, never a later window."""
    now = int(time.time())
    with connect(path) as c:
        c.execute('BEGIN IMMEDIATE')
        for scope, reserved_window_end in reservations:
            row = c.execute(
                'SELECT attempts,reset_at FROM auth_limits WHERE scope=?',
                (scope,),
            ).fetchone()
            if not row or row[1] != reserved_window_end:
                continue
            if row[1] <= now or row[0] <= 1:
                c.execute('DELETE FROM auth_limits WHERE scope=?', (scope,))
            else:
                c.execute(
                    'UPDATE auth_limits SET attempts=attempts-1 WHERE scope=?',
                    (scope,),
                )
        c.commit()



def router(path):
    r = APIRouter(prefix='/api/v1/admin', tags=['admin'])

    def session_token(request: Request):
        header = request.headers.get('authorization', '')
        if header:
            if not header.startswith('Bearer ') or len(header) > 160:
                raise HTTPException(401, 'Admin authentication required')
            return header[7:]
        token = request.cookies.get(ADMIN_COOKIE, '')
        if not token or len(token) > 128:
            raise HTTPException(401, 'Admin authentication required')
        # Cookies are ambient credentials: reject cross-origin mutations.
        site = request.headers.get('sec-fetch-site', '')
        if site and site != 'same-origin':
            raise HTTPException(403, 'Origin rejected')
        if request.method not in ('GET', 'HEAD', 'OPTIONS') and not same_browser_origin(request):
            raise HTTPException(403, 'Origin rejected')
        return token

    def actor(request: Request):
        token = session_token(request)
        with connect(path) as c:
            row = c.execute(
                'SELECT a.id,a.email FROM admin_sessions s JOIN admin_accounts a ON a.id=s.admin_id '
                'WHERE s.token_hash=? AND s.expires_at>? AND a.disabled_at IS NULL',
                (digest(token), int(time.time()))
            ).fetchone()
        if not row:
            raise HTTPException(401, 'Admin session expired')
        return {'id': row[0], 'email': row[1]}

    def audit(c, admin, action, target=None, details=None):
        c.execute('INSERT INTO admin_audit_log(admin_id,action,target_account_id,details) VALUES(?,?,?,?)',
                  (admin['id'], action, target, json.dumps(details or {}, ensure_ascii=False)))

    @r.post('/login')
    def login(body: AdminLogin, request: Request):
        from auth import DUMMY

        email = email_key(body.email)
        # Use the verified raw-peer-aware proxy policy, never X-Forwarded-For directly.
        peer = client_ip(request)
        scopes = _admin_login_scopes(email, peer)
        reservations = _reserve_admin_login_attempt(path, scopes)

        success = False
        with connect(path) as c:
            row = c.execute(
                'SELECT id,password_hash,disabled_at FROM admin_accounts WHERE email=?',
                (email,),
            ).fetchone()
            # Unknown and disabled accounts run the same PBKDF2 work as active accounts.
            stored_hash = row[1] if row and row[2] is None else DUMMY
            valid_password = verify(body.password, stored_hash)

            if row and row[2] is None and valid_password:
                c.execute('BEGIN IMMEDIATE')
                # Re-check status inside the write transaction before issuing a session.
                active = c.execute(
                    'SELECT 1 FROM admin_accounts '
                    'WHERE id=? AND disabled_at IS NULL AND password_hash=? AND email=?',
                    (row[0], row[1], email),
                ).fetchone()
                if active:
                    token = secrets.token_urlsafe(48)
                    c.execute('DELETE FROM admin_sessions WHERE expires_at<=?', (int(time.time()),))
                    c.execute(
                        'INSERT INTO admin_sessions(token_hash,admin_id,expires_at) VALUES(?,?,?)',
                        (digest(token), row[0], int(time.time()) + TTL),
                    )
                    c.execute(
                        'UPDATE admin_accounts SET last_login_at=CURRENT_TIMESTAMP WHERE id=?',
                        (row[0],),
                    )
                    audit(c, {'id': row[0]}, 'admin.login')
                    c.commit()
                    success = True
                else:
                    c.rollback()

        if not success:
            # Failed attempts keep their reservations and count toward both limits.
            raise HTTPException(401, 'Invalid admin credentials')

        # Only failed attempts remain in the counters; release this successful attempt.
        _release_admin_login_attempt(path, reservations)
        return {'access_token': token, 'token_type': 'bearer', 'expires_in': TTL}

    @r.post('/browser-login')
    def browser_login(body: AdminLogin, request: Request, response: Response):
        site = request.headers.get('sec-fetch-site', '')
        if (site and site != 'same-origin') or not same_browser_origin(request):
            raise HTTPException(403, 'Origin rejected')
        result = login(body, request)
        token = result['access_token']
        old = request.cookies.get(ADMIN_COOKIE, '')
        if old and len(old) <= 128:
            with connect(path) as c:
                c.execute('DELETE FROM admin_sessions WHERE token_hash=?', (digest(old),))
                c.commit()
        response.set_cookie(ADMIN_COOKIE, token, httponly=True,
                            secure=external_scheme(request)=='https', samesite='strict',
                            max_age=TTL, path=ADMIN_COOKIE_PATH)
        return {'status': 'ok', 'expires_in': TTL}

    @r.get('/me')
    def me(admin=Depends(actor)):
        return admin

    @r.post('/logout')
    def logout(request: Request, response: Response, admin=Depends(actor)):
        token = session_token(request)
        with connect(path) as c:
            c.execute('DELETE FROM admin_sessions WHERE token_hash=?', (digest(token),))
            audit(c, admin, 'admin.logout')
            c.commit()
        if request.cookies.get(ADMIN_COOKIE) == token:
            response.delete_cookie(ADMIN_COOKIE, path=ADMIN_COOKIE_PATH, httponly=True,
                                   secure=external_scheme(request)=='https', samesite='strict')
        return {'status': 'ok'}

    @r.get('/overview')
    def overview(admin=Depends(actor)):
        with connect(path) as c:
            total = c.execute('SELECT count(*) FROM accounts').fetchone()[0]
            coaches = c.execute("SELECT count(*) FROM accounts WHERE role='coach'").fetchone()[0]
            students = c.execute("SELECT count(*) FROM accounts WHERE role='student'").fetchone()[0]
            active = c.execute('SELECT count(*) FROM accounts WHERE disabled_at IS NULL').fetchone()[0]
            disabled = total - active
        return {'total': total, 'coaches': coaches, 'students': students, 'active': active, 'disabled': disabled}

    @r.get('/accounts')
    def accounts(q: str = '', role: str = '', status: str = 'all', limit_n: int = 100, offset: int = 0, admin=Depends(actor)):
        if role not in ('', 'coach', 'student') or status not in ('all', 'active', 'disabled'):
            raise HTTPException(422, 'Invalid filter')
        limit_n = max(1, min(limit_n, 200)); offset = max(0, offset)
        sql = 'SELECT id,email,role,first_name,last_name,phone,gender,created_at,disabled_at FROM accounts WHERE 1=1'
        args = []
        if role:
            sql += ' AND role=?'; args.append(role)
        if status == 'active': sql += ' AND disabled_at IS NULL'
        if status == 'disabled': sql += ' AND disabled_at IS NOT NULL'
        if q.strip():
            sql += ' AND (email LIKE ? OR first_name LIKE ? OR last_name LIKE ? OR phone LIKE ?)'
            v = '%' + q.strip()[:100] + '%'; args.extend([v,v,v,v])
        with connect(path) as c:
            total = c.execute('SELECT count(*) FROM (' + sql + ')', args).fetchone()[0]
            rows = c.execute(sql + ' ORDER BY created_at DESC LIMIT ? OFFSET ?', args + [limit_n, offset]).fetchall()
        keys = ('id','email','role','first_name','last_name','phone','gender','created_at','disabled_at')
        return {'total': total, 'items': [dict(zip(keys, row)) for row in rows], 'limit': limit_n, 'offset': offset}

    @r.post('/accounts', status_code=201)
    def create_account(body: AccountCreate, admin=Depends(actor)):
        if body.role not in ('coach','student') or body.gender not in ('male','female','unspecified'):
            raise HTTPException(422, 'Invalid role or gender')
        email = email_key(body.email); first = clean_person_name(body.first_name)
        last = clean_person_name(body.last_name); phone = iran_mobile(body.phone)
        uid = str(uuid.uuid4())
        try:
            with connect(path) as c:
                c.execute('BEGIN IMMEDIATE')
                c.execute('INSERT INTO accounts(id,email,password_hash,role,first_name,last_name,phone,gender) VALUES(?,?,?,?,?,?,?,?)',
                          (uid,email,password_hash(body.password),body.role,first,last,phone,body.gender))
                audit(c, admin, 'account.create', uid, {'email':email,'role':body.role})
                c.commit()
        except sqlite3.IntegrityError:
            raise HTTPException(409, 'Account unavailable')
        return {'id':uid,'email':email,'role':body.role,'first_name':first,'last_name':last,'phone':phone,'gender':body.gender}

    @r.patch('/accounts/{account_id}')
    def update_account(account_id: str, body: AccountUpdate, admin=Depends(actor)):
        fields = body.model_dump(exclude_unset=True)
        if not fields: raise HTTPException(400, 'No changes supplied')
        for key in ('email','role','first_name','last_name','phone','gender'):
            if key in fields and fields[key] is None: raise HTTPException(422, key+' cannot be empty')
        if fields.get('role') not in (None,'coach','student'): raise HTTPException(422,'Invalid role')
        if fields.get('gender') not in (None,'male','female','unspecified'): raise HTTPException(422,'Invalid gender')
        if 'email' in fields:
            if fields['email'] is None: raise HTTPException(422,'Email cannot be empty')
            fields['email'] = email_key(fields['email'])
        if 'first_name' in fields: fields['first_name'] = clean_person_name(fields['first_name'])
        if 'last_name' in fields: fields['last_name'] = clean_person_name(fields['last_name'])
        if 'phone' in fields: fields['phone'] = iran_mobile(fields['phone'])
        disabled = fields.pop('disabled', None)
        revoke_sessions = disabled is not None or 'email' in fields or 'role' in fields
        assignments = ','.join(k+'=?' for k in fields)
        try:
            with connect(path) as c:
                c.execute('BEGIN IMMEDIATE')
                if fields:
                    result = c.execute('UPDATE accounts SET '+assignments+' WHERE id=?', list(fields.values())+[account_id])
                    if not result.rowcount: raise HTTPException(404,'Account not found')
                elif not c.execute('SELECT 1 FROM accounts WHERE id=?',(account_id,)).fetchone():
                    raise HTTPException(404,'Account not found')
                if disabled is not None:
                    if disabled: c.execute('UPDATE accounts SET disabled_at=CURRENT_TIMESTAMP WHERE id=?',(account_id,))
                    else: c.execute('UPDATE accounts SET disabled_at=NULL WHERE id=?',(account_id,))
                # Revoke all existing sessions after security-sensitive account changes.
                # Keep this in the same transaction as the account update so no stale
                # session survives a role/email change if the transaction commits.
                if revoke_sessions:
                    c.execute('DELETE FROM sessions WHERE account_id=?',(account_id,))
                    c.execute('DELETE FROM password_resets WHERE account_id=?',(account_id,))
                audit(c, admin, 'account.update', account_id, {'fields':sorted(list(fields.keys()) + (['disabled'] if disabled is not None else []))})
                c.commit()
        except sqlite3.IntegrityError:
            # Unique-email and role-bound relationship constraints are expected
            # conflicts, not server errors. The transaction is rolled back.
            raise HTTPException(409, 'Account update conflicts with existing account or relationship data')
        return {'status':'updated'}

    @r.post('/accounts/{account_id}/reset-password')
    def reset_password(account_id: str, body: PasswordReset, admin=Depends(actor)):
        with connect(path) as c:
            c.execute('BEGIN IMMEDIATE')
            if not c.execute('SELECT 1 FROM accounts WHERE id=?',(account_id,)).fetchone():
                raise HTTPException(404,'Account not found')
            c.execute('UPDATE accounts SET password_hash=? WHERE id=?',(password_hash(body.password),account_id))
            c.execute('DELETE FROM sessions WHERE account_id=?',(account_id,))
            # A privileged reset invalidates every outstanding self-service token.
            c.execute('DELETE FROM password_resets WHERE account_id=?',(account_id,))
            audit(c, admin, 'account.password_reset', account_id)
            c.commit()
        return {'status':'password_reset'}

    @r.delete('/accounts/{account_id}')
    def disable_account(account_id: str, admin=Depends(actor)):
        # Safe default: remove access but preserve the account and its history for recovery.
        with connect(path) as c:
            c.execute('BEGIN IMMEDIATE')
            result = c.execute('UPDATE accounts SET disabled_at=CURRENT_TIMESTAMP WHERE id=? AND disabled_at IS NULL',(account_id,))
            if not result.rowcount: raise HTTPException(404,'Active account not found')
            c.execute('DELETE FROM sessions WHERE account_id=?',(account_id,))
            c.execute('DELETE FROM password_resets WHERE account_id=?',(account_id,))
            audit(c, admin, 'account.disable', account_id, {'mode':'reversible'})
            c.commit()
        return {'status':'disabled','recoverable':True}

    @r.post('/accounts/{account_id}/delete-permanently')
    def permanently_delete_account(account_id: str, body: PermanentDelete, admin=Depends(actor)):
        # Keep the existing reversible DELETE endpoint unchanged. Restrict
        # irreversible deletion to accounts without dependent business data.
        if body.confirm is not True:
            raise HTTPException(400, 'Explicit deletion confirmation required')
        try:
            with connect(path) as c:
                c.execute('BEGIN IMMEDIATE')
                if not c.execute('SELECT 1 FROM accounts WHERE id=?',(account_id,)).fetchone():
                    raise HTTPException(404, 'Account not found')
                if c.execute('SELECT 1 FROM privacy_requests WHERE account_id=?',(account_id,)).fetchone():
                    raise HTTPException(409, 'Account has dependent data; disable instead')
                # Foreign keys block linked plans, documents, workspaces,
                # assessments, messages and relationships. Sessions/reset tokens
                # and consent records are removed by existing schema cascades.
                c.execute('DELETE FROM accounts WHERE id=?',(account_id,))
                audit(c, admin, 'account.delete_permanently', account_id)
                c.commit()
        except sqlite3.IntegrityError:
            raise HTTPException(409, 'Account has dependent data; disable instead')
        return {'status':'deleted','recoverable':False}

    @r.post('/accounts/{account_id}/restore')
    def restore_account(account_id: str, admin=Depends(actor)):
        with connect(path) as c:
            c.execute('BEGIN IMMEDIATE')
            result = c.execute('UPDATE accounts SET disabled_at=NULL WHERE id=? AND disabled_at IS NOT NULL',(account_id,))
            if not result.rowcount: raise HTTPException(404,'Disabled account not found')
            c.execute('DELETE FROM sessions WHERE account_id=?',(account_id,))
            c.execute('DELETE FROM password_resets WHERE account_id=?',(account_id,))
            audit(c, admin, 'account.restore', account_id)
            c.commit()
        return {'status':'restored'}

    @r.get('/audit')
    def audit_log(limit_n: int = 100, offset: int = 0, admin=Depends(actor)):
        limit_n = max(1,min(limit_n,200)); offset=max(0,offset)
        with connect(path) as c:
            rows=c.execute('SELECT id,admin_id,action,target_account_id,details,created_at FROM admin_audit_log ORDER BY id DESC LIMIT ? OFFSET ?',(limit_n,offset)).fetchall()
        return {'items':[dict(id=a,admin_id=b,action=d,target_account_id=e,details=json.loads(f),created_at=g) for a,b,d,e,f,g in rows]}
    return r
