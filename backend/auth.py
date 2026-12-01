"""Server-side auth, opaque bearer sessions, local development scope."""
import hashlib, hmac, secrets, time, uuid, sqlite3, re
from fastapi import APIRouter, HTTPException, Request, Depends, Response
from pydantic import BaseModel, Field
from typing import Literal
from db import connect
import reset_mail
import logging
from fastapi import BackgroundTasks

ITERATIONS=600_000
TTL=8*3600
PRIVACY_POLICY_VERSION="2026-11-27-v1"

def digest(value): return hashlib.sha256(value.encode()).hexdigest()
def password_hash(password):
    salt=secrets.token_hex(16)
    return salt+'$'+hashlib.pbkdf2_hmac('sha256',password.encode(),bytes.fromhex(salt),ITERATIONS).hex()
def verify(password, stored):
    try:
        salt, expected=stored.split('$')
        actual=hashlib.pbkdf2_hmac('sha256',password.encode(),bytes.fromhex(salt),ITERATIONS).hex()
        return hmac.compare_digest(actual,expected)
    except (ValueError,TypeError): return False
DUMMY=password_hash(secrets.token_hex(32))

class Login(BaseModel):
    email: str=Field(min_length=3,max_length=254)
    password: str=Field(min_length=1,max_length=128)
class Register(Login):
    password: str=Field(min_length=12,max_length=128)
    role: Literal['coach','student']
    first_name: str=Field(min_length=2,max_length=60)
    last_name: str=Field(min_length=2,max_length=60)
    phone: str=Field(min_length=10,max_length=16)
    gender: Literal['male','female']
    privacy_consent: bool = False
class ProfileUpdate(BaseModel):
    first_name: str=Field(min_length=2,max_length=60)
    last_name: str=Field(min_length=2,max_length=60)
    phone: str=Field(min_length=10,max_length=16)
    gender: Literal['male','female']
class Change(BaseModel):
    old_password: str=Field(min_length=1,max_length=128)
    new_password: str=Field(min_length=12,max_length=128)
class ResetRequest(BaseModel):
    email: str=Field(min_length=3,max_length=254)
class BrowserLogin(Login):
    role: Literal['coach','student'] | None = None
class Reset(BaseModel):
    token: str=Field(min_length=20,max_length=128)
    new_password: str=Field(min_length=12,max_length=128)

def email_key(email):
    value=email.strip().lower()
    if not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+',value): raise HTTPException(422,'Invalid email')
    return value

_DIGIT_MAP=str.maketrans('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩','01234567890123456789')
def clean_person_name(value):
    value=' '.join(str(value or '').split()).strip()
    value=re.sub(r'[\x00-\x1f\x7f<>]', '', value)
    if len(value)<2 or len(value)>60 or not any(ch.isalpha() for ch in value):
        raise HTTPException(422,'نام و نام خانوادگی را کامل وارد کنید')
    return value
def iran_mobile(value):
    raw=str(value or '').translate(_DIGIT_MAP).strip()
    raw=re.sub(r'[\s()\-]', '', raw)
    if raw.startswith('+98') and len(raw)==13: raw='0'+raw[3:]
    elif raw.startswith('0098') and len(raw)==14: raw='0'+raw[4:]
    elif raw.startswith('98') and len(raw)==12: raw='0'+raw[2:]
    if not re.fullmatch(r'09[0-9]{9}',raw):
        raise HTTPException(422,'شماره موبایل معتبر ایران وارد کنید؛ مانند ۰۹۱۲۱۲۳۴۵۶۷')
    return raw

def limit(path,scope,maximum=10):
    now=int(time.time())
    with connect(path) as c:
        c.execute('BEGIN IMMEDIATE')
        c.execute('DELETE FROM auth_limits WHERE reset_at<=?',(now,))
        row=c.execute('SELECT attempts FROM auth_limits WHERE scope=?',(scope,)).fetchone()
        if row and row[0]>=maximum: raise HTTPException(429,'Try again later',headers={'Retry-After':'900'})
        c.execute('INSERT INTO auth_limits VALUES(?,1,?) ON CONFLICT(scope) DO UPDATE SET attempts=attempts+1',(scope,now+900)); c.commit()

def issue_reset(path, email):
    """Trusted operator only; never exposed as a public reset-token API."""
    token=secrets.token_urlsafe(32)
    with connect(path) as c:
        c.execute('BEGIN IMMEDIATE')
        row=c.execute('SELECT id FROM accounts WHERE email=? AND disabled_at IS NULL',(email_key(email),)).fetchone()
        if not row: raise ValueError('Account unavailable')
        c.execute('DELETE FROM password_resets WHERE account_id=? OR expires_at<=?',(row[0],int(time.time())))
        c.execute('INSERT INTO password_resets VALUES(?,?,?)',(digest(token),row[0],int(time.time())+900)); c.commit()
    return token

def current_user(path, request, expected_role=None):
    """Resolve the active role-specific browser session, or an explicit bearer token.

    Browser tabs share cookies, so coach and student use separate cookie names.
    The page bootstrap sends X-GrowFit-Role on same-origin API calls to select
    the correct cookie without allowing one role's login/logout to replace the other.
    """
    requested_role = expected_role or request.headers.get('x-growfit-role')
    if requested_role and requested_role not in ('coach', 'student'):
        raise HTTPException(400, 'Invalid role context')
    auth_header=request.headers.get('authorization','')
    if auth_header:
        if not auth_header.startswith('Bearer ') or len(auth_header)>150:
            raise HTTPException(401,'Authentication required')
        token=auth_header[7:]
    else:
        token = request.cookies.get(f'gf_{requested_role}_session', '') if requested_role else ''
        # Keep compatibility with old clients and local scripts that still use gf_session.
        if not token:
            token=request.cookies.get('gf_session','')
        if request.method not in ('GET','HEAD','OPTIONS') and request.headers.get('origin') != str(request.base_url).rstrip('/'):
            raise HTTPException(403,'Origin rejected')
    if not token or len(token)>128: raise HTTPException(401,'Authentication required')
    key=digest(token)
    with connect(path) as c:
        row=c.execute('SELECT a.id,a.email,a.role,a.first_name,a.last_name,a.phone,a.gender FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>? AND a.disabled_at IS NULL',(key,int(time.time()))).fetchone()
    if not row: raise HTTPException(401,'Authentication required')
    if requested_role and row[2] != requested_role:
        raise HTTPException(403, 'Role session mismatch')
    # Health/body/performance data is sensitive. No authenticated API may
    # process it until the account has accepted the current, versioned notice.
    api_path=request.url.path
    privacy_exempt = (api_path.startswith('/api/v1/privacy/') or api_path in {
        '/api/v1/auth/logout', '/api/v1/auth/me'
    })
    if api_path.startswith('/api/v1/') and not privacy_exempt:
        with connect(path) as c:
            consent=c.execute('SELECT 1 FROM privacy_consents WHERE account_id=? AND policy_version=?',(row[0],PRIVACY_POLICY_VERSION)).fetchone()
        if not consent:
            raise HTTPException(428, 'Privacy consent required')
    return dict(id=row[0],email=row[1],role=row[2],first_name=row[3],last_name=row[4],phone=row[5],gender=row[6],key=key)

def router(path):
    r=APIRouter(prefix='/api/v1/auth')
    def current(request: Request): return current_user(path,request)
    def peer(request): return request.client.host if request.client else 'unknown'
    @r.post('/register',status_code=201)
    def register(body:Register,request:Request):
        if not body.privacy_consent:
            raise HTTPException(400,'Explicit privacy consent is required')
        limit(path,'register:'+peer(request),5)
        email=email_key(body.email); uid=str(uuid.uuid4())
        first_name=clean_person_name(body.first_name); last_name=clean_person_name(body.last_name)
        phone=iran_mobile(body.phone)
        try:
            with connect(path) as c:
                c.execute('BEGIN IMMEDIATE')
                c.execute('INSERT INTO accounts(id,email,password_hash,role,first_name,last_name,phone,gender) VALUES(?,?,?,?,?,?,?,?)',(uid,email,password_hash(body.password),body.role,first_name,last_name,phone,body.gender))
                c.execute('INSERT INTO privacy_consents(account_id,policy_version,source) VALUES(?,?,?)',(uid,PRIVACY_POLICY_VERSION,'registration'))
                c.commit()
        except sqlite3.IntegrityError: raise HTTPException(409,'Account unavailable')
        return {'id':uid,'role':body.role,'first_name':first_name,'last_name':last_name,'gender':body.gender,'privacy_policy_version':PRIVACY_POLICY_VERSION}
    @r.post('/login')
    def login(body:Login,request:Request):
        email=email_key(body.email); limit(path,'login-ip:'+peer(request),30); limit(path,'login-account:'+digest(email),10)
        with connect(path) as c:
            row=c.execute('SELECT id,password_hash,disabled_at FROM accounts WHERE email=?',(email,)).fetchone()
            valid=verify(body.password,row[1] if row else DUMMY)
            if not valid or not row or row[2]: raise HTTPException(401,'Invalid credentials')
            token=secrets.token_urlsafe(32); now=int(time.time())
            c.execute('BEGIN IMMEDIATE')
            check=c.execute('SELECT password_hash,disabled_at FROM accounts WHERE id=?',(row[0],)).fetchone()
            if not check or check[0]!=row[1] or check[1]: raise HTTPException(401,'Invalid credentials')
            c.execute('DELETE FROM sessions WHERE expires_at<=?',(now,))
            c.execute('INSERT INTO sessions VALUES(?,?,?)',(digest(token),row[0],now+TTL)); c.commit()
        return {'access_token':token,'token_type':'bearer','expires_in':TTL}
    @r.post('/browser-login')
    def browser_login(body:BrowserLogin,request:Request,response:Response):
        if request.headers.get('origin') != str(request.base_url).rstrip('/'):
            raise HTTPException(403,'Origin rejected')
        result=login(body,request)
        token=result['access_token']
        with connect(path) as c:
            row=c.execute('SELECT a.id,a.role FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=?',(digest(token),)).fetchone()
            if not row:
                raise HTTPException(401,'Authentication required')
            account_id, actual_role = row
            if body.role and body.role != actual_role:
                c.execute('DELETE FROM sessions WHERE token_hash=?',(digest(token),))
                c.commit()
                raise HTTPException(403,'Selected role does not match this account')
            cookie_name=f'gf_{actual_role}_session'
            old=request.cookies.get(cookie_name)
            if old:
                c.execute('DELETE FROM sessions WHERE token_hash=?',(digest(old),))
                c.commit()
        response.set_cookie(cookie_name,token,httponly=True,secure=request.url.scheme=='https',samesite='strict',max_age=TTL,path='/')
        # Compatibility cookie for older scripts/tests; authenticated app tabs select
        # their own role-specific cookie via X-GrowFit-Role.
        response.set_cookie('gf_session',token,httponly=True,secure=request.url.scheme=='https',samesite='strict',max_age=TTL,path='/')
        return {'id':account_id,'role':actual_role}
    @r.get('/me')
    def me(user=Depends(current)): return {k:user[k] for k in ('id','email','role','first_name','last_name','phone','gender')}
    @r.patch('/profile')
    def update_profile(body:ProfileUpdate,request:Request,user=Depends(current)):
        first_name=clean_person_name(body.first_name); last_name=clean_person_name(body.last_name); phone=iran_mobile(body.phone)
        with connect(path) as c:
            c.execute('UPDATE accounts SET first_name=?,last_name=?,phone=?,gender=? WHERE id=? AND disabled_at IS NULL',(first_name,last_name,phone,body.gender,user['id']))
            c.commit()
        return {'id':user['id'],'role':user['role'],'first_name':first_name,'last_name':last_name,'phone':phone,'gender':body.gender,'profile_complete':True}
    @r.get('/coach-check')
    def coach(user=Depends(current)):
        if user['role']!='coach': raise HTTPException(403,'Forbidden')
        return {'role':'coach'}
    @r.post('/logout')
    def logout(response:Response,request:Request,user=Depends(current)):
        with connect(path) as c:
            c.execute('DELETE FROM sessions WHERE token_hash=?',(user['key'],)); c.commit()
        response.delete_cookie(f"gf_{user['role']}_session",path='/')
        legacy=request.cookies.get('gf_session','')
        if legacy and digest(legacy)==user['key']:
            response.delete_cookie('gf_session',path='/')
        return {'status':'ok'}
    @r.post('/change-password')
    def change(body:Change, user=Depends(current)):
        limit(path,'change:'+user['id'])
        with connect(path) as c:
            row=c.execute('SELECT password_hash FROM accounts WHERE id=?',(user['id'],)).fetchone()
            if not verify(body.old_password,row[0]): raise HTTPException(401,'Invalid credentials')
            c.execute('BEGIN IMMEDIATE')
            result=c.execute('UPDATE accounts SET password_hash=? WHERE id=? AND password_hash=?',(password_hash(body.new_password),user['id'],row[0]))
            if result.rowcount!=1: raise HTTPException(409,'Retry')
            c.execute('DELETE FROM sessions WHERE account_id=?',(user['id'],)); c.execute('DELETE FROM password_resets WHERE account_id=?',(user['id'],)); c.commit()
        return {'status':'ok'}
    @r.post('/request-reset',status_code=202)
    def request_reset(body:ResetRequest,request:Request,background:BackgroundTasks):
        email=email_key(body.email)
        limit(path,'reset-request-ip:'+peer(request),10)
        limit(path,'reset-request-account:'+digest(email),3)
        if not reset_mail.configured(): raise HTTPException(503,'Email delivery not configured')
        def deliver():
            try:
                token=issue_reset(path,email)
                reset_mail.send(email,token)
            except ValueError: pass
            except Exception: logging.getLogger(__name__).warning('Password reset delivery failed')
        background.add_task(deliver)
        return {'status':'accepted'}
    @r.post('/reset-password')
    def reset(body:Reset,request:Request):
        limit(path,'reset:'+peer(request))
        with connect(path) as c:
            c.execute('BEGIN IMMEDIATE')
            row=c.execute('SELECT p.account_id FROM password_resets p JOIN accounts a ON a.id=p.account_id WHERE token_hash=? AND expires_at>? AND a.disabled_at IS NULL',(digest(body.token),int(time.time()))).fetchone()
            if not row: raise HTTPException(400,'Invalid or expired token')
            c.execute('UPDATE accounts SET password_hash=? WHERE id=?',(password_hash(body.new_password),row[0])); c.execute('DELETE FROM password_resets WHERE account_id=?',(row[0],)); c.execute('DELETE FROM sessions WHERE account_id=?',(row[0],)); c.commit()
        return {'status':'ok'}
    return r
