"""Iran-oriented privacy controls for GrowFit accounts."""
from __future__ import annotations
import json, uuid
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from auth import current_user, PRIVACY_POLICY_VERSION
from db import connect

class ConsentBody(BaseModel):
    accepted: bool
    policy_version: str = Field(min_length=1, max_length=40)

class DeleteBody(BaseModel):
    reason: str = Field(default='', max_length=1000)

def router(path):
    r=APIRouter(prefix='/api/v1/privacy', tags=['privacy'])
    def actor(request: Request):
        u=current_user(path, request)
        if request.headers.get('x-growfit-owner', u['id']) != u['id']:
            raise HTTPException(403, 'Account changed')
        return u

    @r.get('/status')
    def status(request: Request):
        u=actor(request)
        with connect(path) as c:
            row=c.execute('SELECT policy_version,accepted_at FROM privacy_consents WHERE account_id=?',(u['id'],)).fetchone()
            pending=c.execute("SELECT id,created_at FROM privacy_requests WHERE account_id=? AND request_type='delete' AND status IN ('pending','processing') ORDER BY created_at DESC LIMIT 1",(u['id'],)).fetchone()
        return {'accepted':bool(row and row[0]==PRIVACY_POLICY_VERSION),'policy_version':PRIVACY_POLICY_VERSION,'accepted_at':row[1] if row else None,'delete_request_pending':bool(pending),'delete_request_created_at':pending[1] if pending else None}

    @r.post('/consent')
    def consent(body: ConsentBody, request: Request):
        u=actor(request)
        if not body.accepted or body.policy_version != PRIVACY_POLICY_VERSION:
            raise HTTPException(400,'Current privacy policy must be explicitly accepted')
        with connect(path) as c:
            c.execute('INSERT INTO privacy_consents(account_id,policy_version,source) VALUES(?,?,?) ON CONFLICT(account_id) DO UPDATE SET policy_version=excluded.policy_version,accepted_at=CURRENT_TIMESTAMP,source=excluded.source',(u['id'],PRIVACY_POLICY_VERSION,'account-settings'))
            c.commit()
        return {'accepted':True,'policy_version':PRIVACY_POLICY_VERSION}

    @r.post('/withdraw')
    def withdraw(request: Request):
        u=actor(request)
        with connect(path) as c:
            c.execute('DELETE FROM privacy_consents WHERE account_id=?',(u['id'],))
            c.commit()
        return {'accepted':False,'status':'withdrawn'}

    @r.get('/export')
    def export(request: Request):
        u=actor(request); uid=u['id']
        with connect(path) as c:
            c.execute('BEGIN')
            account=c.execute('SELECT id,email,role,first_name,last_name,phone,gender,created_at,disabled_at FROM accounts WHERE id=?',(uid,)).fetchone()
            def rows(sql,args=(uid,)):
                cur=c.execute(sql,args); names=[d[0] for d in cur.description]; return [dict(zip(names,row)) for row in cur.fetchall()]
            data={
              'account':dict(zip(['id','email','role','first_name','last_name','phone','gender','created_at','disabled_at'],account)) if account else None,
              'workspace':rows('SELECT revision,payload,updated_at FROM workspaces WHERE owner_id=?'),
              'workspace_history':rows('SELECT revision,payload,created_at FROM workspace_history WHERE owner_id=?'),
              'private_documents':rows('SELECT document_id,kind,payload,revision,updated_at FROM private_documents WHERE owner_id=?'),
              'athlete_profile':rows('SELECT payload,revision,updated_at FROM athlete_profiles WHERE student_id=?'),
              'athlete_assessments':rows('SELECT id,payload,created_at,created_by,created_by_role FROM athlete_assessments WHERE student_id=?'),
              'relationships':rows('SELECT coach_id,student_id,status,created_at FROM coach_student_links WHERE coach_id=? OR student_id=?',(uid,uid)),
              'messages':rows('SELECT id,coach_id,student_id,sender_id,body,created_at,read_at FROM coach_student_messages WHERE coach_id=? OR student_id=?',(uid,uid)),
              'privacy_consent':rows('SELECT policy_version,accepted_at,source FROM privacy_consents WHERE account_id=?'),
            }
        return data

    @r.post('/delete-request', status_code=202)
    def delete_request(body: DeleteBody, request: Request):
        u=actor(request); rid=str(uuid.uuid4())
        with connect(path) as c:
            c.execute('BEGIN IMMEDIATE')
            existing=c.execute("SELECT id FROM privacy_requests WHERE account_id=? AND request_type='delete' AND status IN ('pending','processing')",(u['id'],)).fetchone()
            if existing: return {'status':'pending','request_id':existing[0]}
            c.execute('INSERT INTO privacy_requests(id,account_id,request_type,reason) VALUES(?,?,?,?)',(rid,u['id'],'delete',body.reason.strip()))
            c.commit()
        return {'status':'pending','request_id':rid}
    return r
