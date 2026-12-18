"""Explicit coach/student consent. No implicit access to workspace snapshots."""
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from auth import current_user, email_key, limit, PRIVACY_POLICY_VERSION
from db import connect

class Invite(BaseModel):
    email: str = Field(min_length=3,max_length=254)

class Decision(BaseModel):
    accept: bool

def router(path):
    def actor(request):
        u=current_user(path,request)
        if request.headers.get('x-growfit-owner',u['id'])!=u['id']: raise HTTPException(403,'Account changed')
        return u
    r=APIRouter(prefix='/api/v1/links')
    @r.get('')
    def listing(request:Request):
        u=actor(request)
        with connect(path) as c:
            rows=c.execute('SELECT coach_id,student_id,status FROM coach_student_links WHERE coach_id=? OR student_id=?',(u['id'],u['id'])).fetchall()
        return [dict(coach_id=a,student_id=b,status=s) for a,b,s in rows]
    @r.post('/invite',status_code=202)
    def invite(body:Invite,request:Request):
        u=actor(request)
        if u['role']!='coach': raise HTTPException(403,'Forbidden')
        limit(path,'invite:'+u['id'],10)
        with connect(path) as c:
            c.execute('BEGIN IMMEDIATE')
            student=c.execute("SELECT id FROM accounts WHERE email=? AND role='student' AND disabled_at IS NULL",(email_key(body.email),)).fetchone()
            if student: c.execute("INSERT INTO coach_student_links(coach_id,student_id,status) VALUES(?,?,'pending') ON CONFLICT(coach_id,student_id) DO UPDATE SET status='pending' WHERE coach_student_links.status='revoked'",(u['id'],student[0]))
            c.commit()
        return {'status':'accepted'}
    @r.post('/{coach_id}/{student_id}/decision')
    def decide(coach_id:str,student_id:str,body:Decision,request:Request):
        u=actor(request)
        if u['role']!='student' or u['id']!=student_id: raise HTTPException(403,'Forbidden')
        with connect(path) as c:
            c.execute('BEGIN IMMEDIATE')
            # Declining remains possible even if the inviter is no longer eligible.
            if body.accept and not c.execute(
                "SELECT 1 FROM accounts a JOIN privacy_consents pc ON pc.account_id=a.id "
                "WHERE a.id=? AND a.role='coach' AND a.disabled_at IS NULL AND pc.policy_version=?",
                (coach_id, PRIVACY_POLICY_VERSION)
            ).fetchone():
                raise HTTPException(404,'No pending invitation')
            result=c.execute("UPDATE coach_student_links SET status=? WHERE coach_id=? AND student_id=? AND status='pending'",('active' if body.accept else 'revoked',coach_id,student_id))
            if not result.rowcount: raise HTTPException(404,'No pending invitation')
            c.commit()
        return {'status':'active' if body.accept else 'revoked'}
    @r.post('/{coach_id}/{student_id}/revoke')
    def revoke(coach_id:str,student_id:str,request:Request):
        u=actor(request)
        if u['id'] not in (coach_id,student_id): raise HTTPException(403,'Forbidden')
        with connect(path) as c:
            result=c.execute("UPDATE coach_student_links SET status='revoked' WHERE coach_id=? AND student_id=?",(coach_id,student_id))
            if not result.rowcount: raise HTTPException(404,'Not found')
            c.execute('DELETE FROM athlete_grants WHERE coach_id=? AND student_id=?',(coach_id,student_id))
            c.commit()
        return {'status':'revoked'}
    return r
