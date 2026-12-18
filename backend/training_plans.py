"""Coach-to-student training plan delivery over an explicitly active relationship."""
import json, uuid
from fastapi import APIRouter, HTTPException, Request, Query, Response
from pydantic import BaseModel, ConfigDict, Field
from auth import current_user, limit, PRIVACY_POLICY_VERSION
from db import connect

MAX_PLAN_BYTES = 1024 * 1024


def valid_training_plan(payload):
    """Accept the current program-builder envelope and its raw legacy form."""
    if not isinstance(payload, dict):
        return False
    plan = payload.get('training', payload)
    if not isinstance(plan, dict) or not isinstance(plan.get('id'), str) or not plan['id'].strip():
        return False
    days, weeks = plan.get('days'), plan.get('weeks')
    return (isinstance(days, list) and bool(days) and all(isinstance(d, str) for d in days)
            and isinstance(weeks, list) and bool(weeks)
            and all(isinstance(w, list) and len(w) == len(days)
                    and all(isinstance(d, dict) and isinstance(d.get('ex'), list)
                            and all(isinstance(e, dict) for e in d['ex']) for d in w)
                    for w in weeks))

class PlanSend(BaseModel):
    model_config = ConfigDict(extra='forbid')
    student_id: str = Field(min_length=1, max_length=80)
    title: str = Field(min_length=1, max_length=160)
    plan: dict
    operation_id: uuid.UUID | None = None

    def clean(self):
        self.title = self.title.strip()
        if not self.title:
            raise ValueError('Plan title required')
        raw = json.dumps(self.plan, ensure_ascii=False, allow_nan=False, separators=(',', ':'))
        if len(raw.encode('utf-8')) > MAX_PLAN_BYTES:
            raise ValueError('Plan too large')
        if not valid_training_plan(self.plan):
            raise ValueError('Invalid training plan structure')
        return raw

def router(path):
    r = APIRouter(prefix='/api/v1/training-plans', tags=['training-plans'])

    def actor(request):
        u = current_user(path, request)
        if request.headers.get('x-growfit-owner', u['id']) != u['id']:
            raise HTTPException(403, 'Account changed')
        return u

    @r.get('/recipients')
    def recipients(request: Request):
        u = actor(request)
        if u['role'] != 'coach':
            raise HTTPException(403, 'Coach only')
        with connect(path) as c:
            rows = c.execute(
                "SELECT a.id,a.first_name,a.last_name,a.email FROM coach_student_links l "
                "JOIN accounts a ON a.id=l.student_id "
                "JOIN privacy_consents pc ON pc.account_id=a.id AND pc.policy_version=? "
                "WHERE l.coach_id=? AND l.status='active' "
                "AND a.role='student' AND a.disabled_at IS NULL ORDER BY a.first_name,a.last_name",
                (PRIVACY_POLICY_VERSION, u['id'],)
            ).fetchall()
        return [{'id':a,'name':(b+' '+d).strip(),'email':e} for a,b,d,e in rows]

    @r.post('/send', status_code=201)
    def send(body: PlanSend, request: Request, response: Response):
        u = actor(request)
        if u['role'] != 'coach':
            raise HTTPException(403, 'Coach only')
        limit(path, 'plan-send:' + u['id'], 30)
        try:
            payload = body.clean()
        except (ValueError, TypeError):
            raise HTTPException(422, 'Invalid or oversized training plan')
        with connect(path) as c:
            c.execute('BEGIN IMMEDIATE')
            allowed = c.execute(
                "SELECT 1 FROM coach_student_links l JOIN accounts s ON s.id=l.student_id "
                "JOIN privacy_consents pc ON pc.account_id=s.id AND pc.policy_version=? "
                "WHERE l.coach_id=? AND l.student_id=? AND l.status='active' "
                "AND s.role='student' AND s.disabled_at IS NULL",
                (PRIVACY_POLICY_VERSION, u['id'], body.student_id)
            ).fetchone()
            if not allowed:
                raise HTTPException(404, 'Active coach-student connection not found')
            # Existing delivery primary key is sufficient for atomic replay protection.
            # A different operation ID is a deliberate new send; legacy clients remain compatible.
            pid = (str(uuid.uuid5(uuid.NAMESPACE_URL, 'growfit:training-plan:' + u['id'] + ':' + str(body.operation_id)))
                   if body.operation_id is not None else str(uuid.uuid4()))
            if body.operation_id is not None:
                existing = c.execute('SELECT coach_id,student_id,title,payload FROM shared_training_plans WHERE id=?', (pid,)).fetchone()
                if existing:
                    canonical = lambda value: json.dumps(value, ensure_ascii=False, sort_keys=True, allow_nan=False, separators=(',', ':'))
                    if (existing[:3] != (u['id'], body.student_id, body.title) or
                            canonical(json.loads(existing[3])) != canonical(body.plan)):
                        raise HTTPException(409, 'Send operation already used for different data')
                    response.status_code = 200
                    return {'id':pid,'status':'sent'}
            c.execute('INSERT INTO shared_training_plans(id,coach_id,student_id,title,payload) VALUES(?,?,?,?,?)',
                      (pid, u['id'], body.student_id, body.title.strip(), payload))
            c.commit()
        return {'id':pid,'status':'sent'}

    @r.get('/received')
    def received(request: Request, limit_n: int = Query(default=50, ge=1, le=100), offset: int = Query(default=0, ge=0)):
        u = actor(request)
        if u['role'] != 'student':
            raise HTTPException(403, 'Student only')
        with connect(path) as c:
            rows = c.execute(
                "SELECT p.id,p.title,p.payload,p.status,p.created_at,p.seen_at,a.first_name,a.last_name,a.email "
                "FROM shared_training_plans p JOIN accounts a ON a.id=p.coach_id "
                "JOIN coach_student_links l ON l.coach_id=p.coach_id AND l.student_id=p.student_id "
                "JOIN privacy_consents pc ON pc.account_id=a.id AND pc.policy_version=? "
                "WHERE p.student_id=? AND l.status='active' AND a.role='coach' AND a.disabled_at IS NULL "
                "ORDER BY p.created_at DESC,p.rowid DESC LIMIT ? OFFSET ?",
                (PRIVACY_POLICY_VERSION, u['id'],limit_n,offset)
            ).fetchall()
        return [{'id':a,'title':b,'plan':json.loads(c),'status':d,'created_at':e,'seen_at':f,
                 'coach_name':(g+' '+h).strip(),'coach_email':i} for a,b,c,d,e,f,g,h,i in rows]

    @r.post('/{plan_id}/seen')
    def mark_seen(plan_id: str, request: Request):
        u = actor(request)
        if u['role'] != 'student':
            raise HTTPException(403, 'Student only')
        with connect(path) as c:
            result = c.execute(
                "UPDATE shared_training_plans SET status='seen',seen_at=CURRENT_TIMESTAMP "
                "WHERE id=? AND student_id=? AND EXISTS (SELECT 1 FROM coach_student_links l "
                "JOIN accounts a ON a.id=l.coach_id AND a.role='coach' AND a.disabled_at IS NULL "
                "JOIN privacy_consents pc ON pc.account_id=a.id AND pc.policy_version=? "
                "WHERE l.coach_id=shared_training_plans.coach_id AND l.student_id=shared_training_plans.student_id AND l.status='active')",
                (plan_id,u['id'],PRIVACY_POLICY_VERSION)
            )
            if not result.rowcount:
                raise HTTPException(404,'Training plan not found')
            c.commit()
        return {'status':'seen'}

    return r
