"""Private coach/student messaging with explicit student consent.

Messages are server-side records. Access requires an active coach/student link
and the student's independent `messages` grant. Revoking either immediately
blocks further reads and writes; historical records remain stored.
"""
from __future__ import annotations

import time
import uuid
from typing import Any

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field, field_validator

from auth import current_user, limit, PRIVACY_POLICY_VERSION
from db import connect


class MessageCreate(BaseModel):
    model_config = ConfigDict(extra='forbid')
    text: str = Field(min_length=1, max_length=2000)

    @field_validator('text')
    @classmethod
    def clean_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError('Message cannot be blank')
        # Keep newlines and tabs; remove other non-printing control characters.
        value = ''.join(ch for ch in value if ch in '\n\t' or ord(ch) >= 32)
        if not value:
            raise ValueError('Message cannot be blank')
        if len(value) > 2000:
            raise ValueError('Message is too long')
        return value


def _pair(user: dict[str, Any], peer_id: str) -> tuple[str, str]:
    if user['role'] == 'coach':
        return user['id'], peer_id
    return peer_id, user['id']


def _require_thread(c, user: dict[str, Any], peer_id: str) -> tuple[str, str]:
    if peer_id == user['id']:
        raise HTTPException(404, 'Not found')
    coach_id, student_id = _pair(user, peer_id)
    row = c.execute(
        "SELECT 1 FROM coach_student_links l "
        "JOIN accounts coach ON coach.id=l.coach_id AND coach.role='coach' AND coach.disabled_at IS NULL "
        "JOIN accounts student ON student.id=l.student_id AND student.role='student' AND student.disabled_at IS NULL "
        "JOIN athlete_grants g ON g.coach_id=l.coach_id AND g.student_id=l.student_id AND g.scope='messages' "
        "JOIN privacy_consents cp ON cp.account_id=l.coach_id AND cp.policy_version=? "
        "JOIN privacy_consents sp ON sp.account_id=l.student_id AND sp.policy_version=? "
        "WHERE l.coach_id=? AND l.student_id=? AND l.status='active'",
        (PRIVACY_POLICY_VERSION, PRIVACY_POLICY_VERSION, coach_id, student_id),
    ).fetchone()
    if not row:
        # A single not-found response avoids exposing whether a relationship exists.
        raise HTTPException(404, 'Not found')
    return coach_id, student_id


def _message(row, current_id: str) -> dict[str, Any]:
    return {
        'id': row[0], 'sender_id': row[1], 'sender_role': row[2],
        'text': row[3], 'created_at': row[4], 'read_at': row[5],
        'is_mine': row[1] == current_id,
    }


def router(path):
    def actor(request: Request):
        user = current_user(path, request)
        if request.headers.get('x-growfit-owner', user['id']) != user['id']:
            raise HTTPException(403, 'Account changed')
        return user

    r = APIRouter(prefix='/api/v1/messages', tags=['private-messaging'])

    @r.get('/conversations')
    def conversations(request: Request):
        user = actor(request)
        uid = user['id']
        with connect(path) as c:
            c.execute('BEGIN')
            if user['role'] == 'coach':
                rows = c.execute(
                    "SELECT l.student_id,a.email "
                    "FROM coach_student_links l JOIN accounts a ON a.id=l.student_id "
                    "JOIN athlete_grants g ON g.coach_id=l.coach_id AND g.student_id=l.student_id AND g.scope='messages' "
                    "JOIN privacy_consents pc ON pc.account_id=a.id AND pc.policy_version=? "
                    "WHERE l.coach_id=? AND l.status='active' AND a.role='student' AND a.disabled_at IS NULL ORDER BY a.email COLLATE NOCASE",
                    (PRIVACY_POLICY_VERSION, uid),
                ).fetchall()
            else:
                rows = c.execute(
                    "SELECT l.coach_id,a.email "
                    "FROM coach_student_links l JOIN accounts a ON a.id=l.coach_id "
                    "JOIN athlete_grants g ON g.coach_id=l.coach_id AND g.student_id=l.student_id AND g.scope='messages' "
                    "JOIN privacy_consents pc ON pc.account_id=a.id AND pc.policy_version=? "
                    "WHERE l.student_id=? AND l.status='active' AND a.role='coach' AND a.disabled_at IS NULL ORDER BY a.email COLLATE NOCASE",
                    (PRIVACY_POLICY_VERSION, uid),
                ).fetchall()
            result = []
            for peer_id, email in rows:
                coach_id, student_id = _pair(user, peer_id)
                unread = c.execute(
                    "SELECT count(*) FROM coach_student_messages "
                    "WHERE coach_id=? AND student_id=? AND sender_id<>? AND read_at IS NULL",
                    (coach_id, student_id, uid),
                ).fetchone()[0]
                last = c.execute(
                    "SELECT body,created_at,sender_id FROM coach_student_messages "
                    "WHERE coach_id=? AND student_id=? ORDER BY created_at DESC,id DESC LIMIT 1",
                    (coach_id, student_id),
                ).fetchone()
                result.append({
                    'peer_id': peer_id, 'peer_email': email,
                    'unread_count': unread,
                    'last_message': ({'text': last[0][:120], 'created_at': last[1], 'is_mine': last[2] == uid} if last else None),
                })
        return result

    @r.get('/{peer_id}')
    def history(
        peer_id: str,
        request: Request,
        limit_count: int = Query(default=50, alias='limit', ge=1, le=100),
        offset: int = Query(default=0, ge=0, le=100000),
    ):
        user = actor(request)
        coach_id, student_id = _pair(user, peer_id)
        with connect(path) as c:
            c.execute('BEGIN')
            _require_thread(c, user, peer_id)
            rows = c.execute(
                "SELECT m.id,m.sender_id,a.role,m.body,m.created_at,m.read_at "
                "FROM coach_student_messages m JOIN accounts a ON a.id=m.sender_id "
                "WHERE m.coach_id=? AND m.student_id=? "
                "ORDER BY m.created_at DESC,m.id DESC LIMIT ? OFFSET ?",
                (coach_id, student_id, limit_count + 1, offset),
            ).fetchall()
            more = len(rows) > limit_count
            rows = rows[:limit_count]
        rows.reverse()
        return {'messages': [_message(row, user['id']) for row in rows], 'has_more': more, 'limit': limit_count, 'offset': offset}

    @r.post('/{peer_id}', status_code=201)
    def send(peer_id: str, body: MessageCreate, request: Request):
        user = actor(request)
        coach_id, student_id = _pair(user, peer_id)
        limit(path, 'messages:' + user['id'], 60)
        message_id = str(uuid.uuid4())
        with connect(path) as c:
            c.execute('BEGIN IMMEDIATE')
            _require_thread(c, user, peer_id)
            count = c.execute(
                'SELECT count(*) FROM coach_student_messages WHERE coach_id=? AND student_id=?',
                (coach_id, student_id),
            ).fetchone()[0]
            if count >= 50000:
                raise HTTPException(409, 'Conversation limit reached')
            c.execute(
                'INSERT INTO coach_student_messages(id,coach_id,student_id,sender_id,body) VALUES(?,?,?,?,?)',
                (message_id, coach_id, student_id, user['id'], body.text),
            )
            row = c.execute(
                'SELECT m.id,m.sender_id,a.role,m.body,m.created_at,m.read_at '
                'FROM coach_student_messages m JOIN accounts a ON a.id=m.sender_id WHERE m.id=?',
                (message_id,),
            ).fetchone()
            c.commit()
        return _message(row, user['id'])

    @r.post('/{peer_id}/read')
    def mark_read(peer_id: str, request: Request):
        user = actor(request)
        coach_id, student_id = _pair(user, peer_id)
        with connect(path) as c:
            c.execute('BEGIN IMMEDIATE')
            _require_thread(c, user, peer_id)
            result = c.execute(
                "UPDATE coach_student_messages SET read_at=CURRENT_TIMESTAMP "
                "WHERE coach_id=? AND student_id=? AND sender_id<>? AND read_at IS NULL",
                (coach_id, student_id, user['id']),
            )
            c.commit()
        return {'marked_read': result.rowcount}

    return r
