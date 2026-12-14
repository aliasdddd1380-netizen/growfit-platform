"""Student-owned athlete profile and structured assessment history.

Coaches can only read explicitly granted scopes. All writes remain student-owned
in this release; coach-side assessment authoring is a later workflow.
"""
from datetime import date
import json, uuid
from typing import Literal
from fastapi import APIRouter, HTTPException, Request, Query
from pydantic import BaseModel, ConfigDict, Field, model_validator
from auth import current_user, limit, PRIVACY_POLICY_VERSION
from db import connect


class Profile(BaseModel):
    model_config = ConfigDict(extra='forbid')
    revision: int = Field(ge=0, le=2**53-2, strict=True)
    name: str = Field(min_length=1, max_length=120)
    sport: str = Field(default='', max_length=100)
    goal: str = Field(default='', max_length=500)
    training_level: Literal['beginner', 'intermediate', 'advanced'] = 'beginner'
    training_days_per_week: int | None = Field(default=None, ge=1, le=7)
    session_minutes: int | None = Field(default=None, ge=15, le=240)
    equipment_access: str = Field(default='', max_length=500)

    @model_validator(mode='after')
    def clean_text(self):
        self.name = self.name.strip()
        if not self.name:
            raise ValueError('Name required')
        self.sport = self.sport.strip()
        self.goal = self.goal.strip()
        self.equipment_access = self.equipment_access.strip()
        return self


class Assessment(BaseModel):
    model_config = ConfigDict(extra='forbid', allow_inf_nan=False)
    date: date
    weight_kg: float | None = Field(default=None, gt=0, le=500)
    height_cm: float | None = Field(default=None, gt=0, le=300)
    waist_cm: float | None = Field(default=None, gt=0, le=300)
    chest_cm: float | None = Field(default=None, gt=0, le=300)
    hip_cm: float | None = Field(default=None, gt=0, le=300)
    arm_cm: float | None = Field(default=None, gt=0, le=150)
    thigh_cm: float | None = Field(default=None, gt=0, le=180)
    calf_cm: float | None = Field(default=None, gt=0, le=100)
    body_fat_percent: float | None = Field(default=None, gt=1, le=70)
    pushups_reps: int | None = Field(default=None, ge=0, le=500)
    plank_seconds: int | None = Field(default=None, ge=0, le=7200)
    run_1km_seconds: int | None = Field(default=None, ge=1, le=7200)
    notes: str = Field(default='', max_length=1000)

    @model_validator(mode='after')
    def validate_measurement(self):
        if self.date > date.today():
            raise ValueError('Future measurement date')
        keys = (
            'weight_kg', 'height_cm', 'waist_cm', 'chest_cm', 'hip_cm',
            'arm_cm', 'thigh_cm', 'calf_cm', 'body_fat_percent',
            'pushups_reps', 'plank_seconds', 'run_1km_seconds'
        )
        if all(getattr(self, key) is None for key in keys):
            raise ValueError('At least one measurement or test result is required')
        self.notes = self.notes.strip()
        return self


class Grant(BaseModel):
    model_config = ConfigDict(extra='forbid')
    scopes: list[Literal['profile', 'assessments', 'assessment_write', 'messages']] = Field(max_length=4)

    @model_validator(mode='after')
    def write_requires_read(self):
        if 'assessment_write' in self.scopes and 'assessments' not in self.scopes:
            raise ValueError('Assessment write permission requires assessment read permission')
        return self


def own_student(u):
    if u['role'] != 'student':
        raise HTTPException(403, 'Student only')
    return u['id']


def permitted(c, u, sid, scope):
    if u['role'] == 'student' and u['id'] == sid:
        return
    if u['role'] == 'coach' and c.execute(
        "SELECT 1 FROM athlete_grants g JOIN coach_student_links l USING(coach_id,student_id) "
        "JOIN accounts a ON a.id=g.student_id "
        "JOIN privacy_consents pc ON pc.account_id=a.id AND pc.policy_version=? "
        "WHERE g.coach_id=? AND g.student_id=? AND g.scope=? AND l.status='active' AND a.role='student' AND a.disabled_at IS NULL",
        (PRIVACY_POLICY_VERSION, u['id'], sid, scope)
    ).fetchone():
        return
    raise HTTPException(404, 'Not found')


def assessment_out(aid, payload, created_by=None, created_by_role=None, created_by_email=None):
    data = json.loads(payload)
    weight, height = data.get('weight_kg'), data.get('height_cm')
    bmi = round(weight / ((height / 100) ** 2), 1) if weight and height else None
    return {'id': aid, **data, 'bmi': bmi, 'created_by': created_by,
            'created_by_role': created_by_role or 'student', 'created_by_email': created_by_email}


def router(path):
    def actor(request):
        u = current_user(path, request)
        if request.headers.get('x-growfit-owner', u['id']) != u['id']:
            raise HTTPException(403, 'Account changed')
        return u

    r = APIRouter(prefix='/api/v1/athletes')

    @r.get('/connections')
    def connections(request: Request):
        u = actor(request)
        with connect(path) as c:
            c.execute('BEGIN')
            rows = c.execute(
                "SELECT l.coach_id,l.student_id,l.status,a.email FROM coach_student_links l "
                "JOIN accounts a ON a.id=CASE WHEN l.coach_id=? THEN l.student_id ELSE l.coach_id END "
                "WHERE (l.coach_id=? OR l.student_id=?) AND a.disabled_at IS NULL "
                "AND l.status IN ('active','pending')",
                (u['id'], u['id'], u['id'])
            ).fetchall()
            return [dict(coach_id=co, student_id=st, status=status, email=email,
                         scopes=[x[0] for x in c.execute(
                             'SELECT scope FROM athlete_grants WHERE coach_id=? AND student_id=? ORDER BY scope',
                             (co, st)
                         )]) for co, st, status, email in rows]

    @r.put('/me/profile')
    def profile_write(body: Profile, request: Request):
        sid = own_student(actor(request))
        data = body.model_dump(exclude={'revision'})
        with connect(path) as c:
            c.execute('BEGIN IMMEDIATE')
            row = c.execute('SELECT revision FROM athlete_profiles WHERE student_id=?', (sid,)).fetchone()
            rev = row[0] if row else 0
            if rev != body.revision:
                raise HTTPException(409, 'Profile changed; reload')
            c.execute(
                'INSERT INTO athlete_profiles(student_id,payload,revision) VALUES(?,?,?) '
                'ON CONFLICT(student_id) DO UPDATE SET payload=excluded.payload,revision=excluded.revision,updated_at=CURRENT_TIMESTAMP',
                (sid, json.dumps(data, ensure_ascii=False), rev + 1)
            )
            c.commit()
        return {'revision': rev + 1, 'data': data}

    @r.get('/{sid}/profile')
    def profile_read(sid: str, request: Request):
        u = actor(request)
        with connect(path) as c:
            c.execute('BEGIN')
            permitted(c, u, sid, 'profile')
            row = c.execute('SELECT revision,payload FROM athlete_profiles WHERE student_id=?', (sid,)).fetchone()
        if not row:
            return {'revision': 0, 'data': None}
        # Old profiles are returned with defaults, so clients remain compatible.
        data = json.loads(row[1])
        data.setdefault('training_level', 'beginner')
        data.setdefault('training_days_per_week', None)
        data.setdefault('session_minutes', None)
        data.setdefault('equipment_access', '')
        return {'revision': row[0], 'data': data}

    @r.post('/me/assessments', status_code=201)
    def assess(body: Assessment, request: Request):
        sid = own_student(actor(request))
        aid = str(uuid.uuid4())
        data = body.model_dump(mode='json')
        with connect(path) as c:
            c.execute('BEGIN IMMEDIATE')
            if c.execute('SELECT count(*) FROM athlete_assessments WHERE student_id=?', (sid,)).fetchone()[0] >= 2000:
                raise HTTPException(409, 'Assessment limit reached')
            c.execute('INSERT INTO athlete_assessments(id,student_id,payload,created_by,created_by_role) VALUES(?,?,?,?,?)',
                      (aid, sid, json.dumps(data, ensure_ascii=False), sid, 'student'))
            c.commit()
        return assessment_out(aid, json.dumps(data, ensure_ascii=False), sid, 'student')

    @r.post('/{sid}/assessments', status_code=201)
    def coach_assess(sid: str, body: Assessment, request: Request):
        u = actor(request)
        if u['role'] != 'coach':
            raise HTTPException(403, 'Coach only')
        aid = str(uuid.uuid4())
        data = body.model_dump(mode='json')
        limit(path, 'coach-assessment:' + u['id'], 60)
        with connect(path) as c:
            c.execute('BEGIN IMMEDIATE')
            # The student must have explicitly granted both read and write scopes.
            allowed = c.execute(
                "SELECT 1 FROM coach_student_links l "
                "JOIN athlete_grants read_g ON read_g.coach_id=l.coach_id AND read_g.student_id=l.student_id AND read_g.scope='assessments' "
                "JOIN athlete_grants write_g ON write_g.coach_id=l.coach_id AND write_g.student_id=l.student_id AND write_g.scope='assessment_write' "
                "JOIN accounts s ON s.id=l.student_id "
                "JOIN privacy_consents pc ON pc.account_id=s.id AND pc.policy_version=? "
                "WHERE l.coach_id=? AND l.student_id=? AND l.status='active' AND s.role='student' AND s.disabled_at IS NULL",
                (PRIVACY_POLICY_VERSION, u['id'], sid)
            ).fetchone()
            if not allowed:
                raise HTTPException(404, 'Not found')
            if c.execute('SELECT count(*) FROM athlete_assessments WHERE student_id=?', (sid,)).fetchone()[0] >= 2000:
                raise HTTPException(409, 'Assessment limit reached')
            payload = json.dumps(data, ensure_ascii=False)
            c.execute('INSERT INTO athlete_assessments(id,student_id,payload,created_by,created_by_role) VALUES(?,?,?,?,?)',
                      (aid, sid, payload, u['id'], 'coach'))
            c.commit()
        return assessment_out(aid, payload, u['id'], 'coach', u['email'])

    @r.get('/{sid}/assessments')
    def history(sid: str, request: Request, limit: int = Query(default=100, ge=1, le=200), offset: int = Query(default=0, ge=0)):
        u = actor(request)
        with connect(path) as c:
            c.execute('BEGIN')
            permitted(c, u, sid, 'assessments')
            rows = c.execute(
                'SELECT x.id,x.payload,x.created_by,x.created_by_role,a.email FROM athlete_assessments x LEFT JOIN accounts a ON a.id=x.created_by WHERE x.student_id=? ORDER BY x.created_at DESC,x.rowid DESC LIMIT ? OFFSET ?',
                (sid, limit, offset)
            ).fetchall()
        return [assessment_out(aid, payload, author, role, email) for aid, payload, author, role, email in rows]

    @r.get('/{sid}/summary')
    def summary(sid: str, request: Request):
        u = actor(request)
        with connect(path) as c:
            c.execute('BEGIN')
            permitted(c, u, sid, 'assessments')
            rows = c.execute(
                "SELECT x.id,x.payload,x.created_by,x.created_by_role,a.email FROM athlete_assessments x LEFT JOIN accounts a ON a.id=x.created_by WHERE x.student_id=? ORDER BY date(json_extract(x.payload, '$.date')) DESC,x.created_at DESC,x.rowid DESC LIMIT 2",
                (sid,)
            ).fetchall()
            count = c.execute('SELECT count(*) FROM athlete_assessments WHERE student_id=?', (sid,)).fetchone()[0]
        latest = assessment_out(*rows[0]) if rows else None
        previous = assessment_out(*rows[1]) if len(rows) > 1 else None
        delta = None
        if latest and previous and latest.get('weight_kg') is not None and previous.get('weight_kg') is not None:
            delta = round(latest['weight_kg'] - previous['weight_kg'], 1)
        return {'total_assessments': count, 'latest': latest, 'previous': previous, 'weight_change_kg': delta}

    @r.delete('/me/assessments/{aid}')
    def remove(aid: str, request: Request):
        sid = own_student(actor(request))
        with connect(path) as c:
            if not c.execute('DELETE FROM athlete_assessments WHERE id=? AND student_id=?', (aid, sid)).rowcount:
                raise HTTPException(404, 'Not found')
            c.commit()
        return {'status': 'deleted'}

    @r.put('/me/grants/{coach_id}')
    def grants(coach_id: str, body: Grant, request: Request):
        sid = own_student(actor(request))
        with connect(path) as c:
            c.execute('BEGIN IMMEDIATE')
            if not c.execute(
                "SELECT 1 FROM coach_student_links l JOIN accounts a ON a.id=l.coach_id "
                "JOIN privacy_consents pc ON pc.account_id=a.id AND pc.policy_version=? "
                "WHERE coach_id=? AND student_id=? AND status='active' AND a.role='coach' AND a.disabled_at IS NULL",
                (PRIVACY_POLICY_VERSION, coach_id, sid)
            ).fetchone():
                raise HTTPException(404, 'Not found')
            c.execute('DELETE FROM athlete_grants WHERE coach_id=? AND student_id=?', (coach_id, sid))
            c.executemany('INSERT INTO athlete_grants VALUES(?,?,?)',
                          [(coach_id, sid, scope) for scope in set(body.scopes)])
            c.commit()
        return {'scopes': sorted(set(body.scopes))}

    return r
