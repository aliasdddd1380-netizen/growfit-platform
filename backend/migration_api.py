"""Owner-scoped legacy snapshots with explicit, conflict-aware workspace import."""
import hashlib
import json
from copy import deepcopy
from fastapi import APIRouter, Request, HTTPException
from pydantic import BaseModel, Field
from auth import current_user
from db import connect

MAX = 2 * 1024 * 1024
MAX_CONFLICT_PATHS = 40


class ApplyRequest(BaseModel):
    expected_revision: int = Field(ge=0, le=2**53-2, strict=True)


def _canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)


def _add_count(value):
    if isinstance(value, list):
        return len(value)
    return 1


def _merge(current, incoming, path, stats):
    """Merge only absent data. Existing scalar values win; conflicts are reported."""
    if current == incoming:
        return deepcopy(current)
    if current is None and incoming is not None:
        stats['added_items'] += _add_count(incoming)
        return deepcopy(incoming)
    if incoming is None:
        return deepcopy(current)
    if isinstance(current, dict) and isinstance(incoming, dict):
        out = deepcopy(current)
        for key, value in incoming.items():
            child = f'{path}.{key}' if path else key
            if key not in out:
                out[key] = deepcopy(value)
                stats['added_items'] += _add_count(value)
            else:
                before = out[key]
                out[key] = _merge(before, value, child, stats)
        return out
    if isinstance(current, list) and isinstance(incoming, list):
        out = deepcopy(current)
        by_id = {}
        for index, item in enumerate(out):
            if isinstance(item, dict) and isinstance(item.get('id'), (str, int)) and str(item['id']).strip():
                by_id.setdefault(str(item['id']), index)
        fingerprints = set()
        for item in out:
            try:
                fingerprints.add(_canonical(item))
            except (TypeError, ValueError):
                pass
        for item in incoming:
            item_id = str(item.get('id')).strip() if isinstance(item, dict) and item.get('id') is not None else ''
            if item_id and item_id in by_id:
                index = by_id[item_id]
                before = out[index]
                merged = _merge(before, item, f'{path}[id={item_id}]', stats)
                if merged != before:
                    stats['merged_items'] += 1
                out[index] = merged
                try:
                    fingerprints.add(_canonical(merged))
                except (TypeError, ValueError):
                    pass
                continue
            try:
                fp = _canonical(item)
            except (TypeError, ValueError):
                fp = None
            if fp is not None and fp in fingerprints:
                continue
            out.append(deepcopy(item))
            stats['added_items'] += 1
            if item_id:
                by_id[item_id] = len(out) - 1
            if fp is not None:
                fingerprints.add(fp)
        return out
    # A conflicting scalar or a shape change is never allowed to overwrite current data.
    stats['conflicts'] += 1
    if len(stats['conflict_paths']) < MAX_CONFLICT_PATHS:
        stats['conflict_paths'].append(path or '$')
    return deepcopy(current)


def _validate_snapshot(data, role):
    if not isinstance(data, dict) or not isinstance(data.get('student'), dict) or not isinstance(data.get('clients'), list):
        raise HTTPException(422, 'Invalid legacy snapshot')
    if data.get('role') not in (None, role):
        raise HTTPException(422, 'Snapshot role does not match account')
    if role == 'student' and data['clients']:
        raise HTTPException(422, 'Student snapshots cannot contain coach client records')
    if any(not isinstance(item, dict) for item in data['clients']):
        raise HTTPException(422, 'Invalid client records')
    clean = deepcopy(data)
    clean.pop('pin', None)
    clean['role'] = role
    return clean


def _stats():
    return {'added_items': 0, 'merged_items': 0, 'conflicts': 0, 'conflict_paths': []}


def router(path):
    def actor(request):
        user = current_user(path, request)
        if request.headers.get('x-growfit-owner', user['id']) != user['id']:
            raise HTTPException(403, 'Account changed')
        return user

    r = APIRouter(prefix='/api/v1/migration')

    @r.post('/snapshot', status_code=201)
    async def upload(request: Request):
        user = actor(request)
        raw = bytearray()
        async for chunk in request.stream():
            raw.extend(chunk)
            if len(raw) > MAX:
                raise HTTPException(413, 'Snapshot too large')
        try:
            obj = json.loads(raw)
            if not isinstance(obj, dict) or obj.get('app') != 'fitplan' or obj.get('kind') != 'backup':
                raise ValueError()
            data = _validate_snapshot(obj.get('data'), user['role'])
            payload = _canonical(data)
        except (ValueError, KeyError, TypeError, RecursionError, UnicodeError):
            raise HTTPException(422, 'Invalid legacy backup')
        key = hashlib.sha256(payload.encode()).hexdigest()
        with connect(path) as c:
            c.execute('BEGIN IMMEDIATE')
            existing = c.execute('SELECT 1 FROM private_documents WHERE owner_id=? AND document_id=?', (user['id'], key)).fetchone()
            count = c.execute("SELECT COUNT(*) FROM private_documents WHERE owner_id=? AND kind='legacy_import'", (user['id'],)).fetchone()[0]
            if not existing and count >= 20:
                raise HTTPException(409, 'Snapshot limit reached')
            c.execute("INSERT OR IGNORE INTO private_documents(owner_id,document_id,kind,payload) VALUES(?,?,'legacy_import',?)", (user['id'], key, payload))
            c.commit()
        return {'id': key, 'duplicate': bool(existing), 'clients': len(data['clients'])}

    @r.get('/snapshots')
    def listing(request: Request):
        user = actor(request)
        with connect(path) as c:
            rows = c.execute(
                "SELECT d.document_id,d.updated_at,i.imported_revision,i.imported_at "
                "FROM private_documents d LEFT JOIN migration_imports i "
                "ON i.owner_id=d.owner_id AND i.snapshot_id=d.document_id "
                "WHERE d.owner_id=? AND d.kind='legacy_import' ORDER BY d.updated_at DESC",
                (user['id'],)
            ).fetchall()
        return [{'id': key, 'created_at': created, 'imported': revision is not None,
                 'imported_revision': revision, 'imported_at': imported_at}
                for key, created, revision, imported_at in rows]

    @r.get('/snapshot/{key}')
    def download(key: str, request: Request):
        user = actor(request)
        with connect(path) as c:
            row = c.execute("SELECT payload FROM private_documents WHERE owner_id=? AND document_id=? AND kind='legacy_import'", (user['id'], key)).fetchone()
        if not row:
            raise HTTPException(404, 'Not found')
        return {'app': 'fitplan', 'kind': 'backup', 'data': json.loads(row[0])}

    @r.get('/snapshot/{key}/preview')
    def preview(key: str, request: Request):
        user = actor(request)
        with connect(path) as c:
            snap = c.execute("SELECT payload FROM private_documents WHERE owner_id=? AND document_id=? AND kind='legacy_import'", (user['id'], key)).fetchone()
            if not snap:
                raise HTTPException(404, 'Snapshot not found')
            imported = c.execute('SELECT imported_revision,stats_json FROM migration_imports WHERE owner_id=? AND snapshot_id=?', (user['id'], key)).fetchone()
            row = c.execute('SELECT revision,payload FROM workspaces WHERE owner_id=?', (user['id'],)).fetchone()
        if imported:
            return {'already_imported': True, 'imported_revision': imported[0], 'stats': json.loads(imported[1]),
                    'current_revision': row[0] if row else 0}
        incoming = _validate_snapshot(json.loads(snap[0]), user['role'])
        current_revision = row[0] if row else 0
        current = json.loads(row[1]) if row else {'role': user['role'], 'student': {}, 'clients': []}
        if not isinstance(current, dict) or not isinstance(current.get('student'), dict) or not isinstance(current.get('clients'), list):
            raise HTTPException(409, 'Current workspace has an unsupported structure; export it before proceeding')
        if current.get('role') not in (None, user['role']) or (user['role'] == 'student' and current['clients']):
            raise HTTPException(409, 'Current workspace role does not match account')
        stats = _stats()
        merged = _merge(current, incoming, '', stats)
        merged.pop('pin', None)
        merged['role'] = user['role']
        size = len(_canonical(merged).encode())
        if size > MAX:
            raise HTTPException(413, 'Merged workspace would exceed the 2 MB limit')
        return {'already_imported': False, 'current_revision': current_revision,
                'incoming_clients': len(incoming['clients']), 'current_clients': len(current['clients']),
                'result_clients': len(merged['clients']), 'stats': stats}

    @r.post('/snapshot/{key}/apply')
    def apply(key: str, body: ApplyRequest, request: Request):
        user = actor(request)
        with connect(path) as c:
            c.execute('BEGIN IMMEDIATE')
            snap = c.execute("SELECT payload FROM private_documents WHERE owner_id=? AND document_id=? AND kind='legacy_import'", (user['id'], key)).fetchone()
            if not snap:
                raise HTTPException(404, 'Snapshot not found')
            imported = c.execute('SELECT imported_revision,stats_json FROM migration_imports WHERE owner_id=? AND snapshot_id=?', (user['id'], key)).fetchone()
            if imported:
                c.commit()
                return {'already_imported': True, 'revision': imported[0], 'stats': json.loads(imported[1])}
            row = c.execute('SELECT revision,payload FROM workspaces WHERE owner_id=?', (user['id'],)).fetchone()
            actual = row[0] if row else 0
            if body.expected_revision != actual:
                raise HTTPException(409, detail={'revision': actual, 'message': 'Workspace changed; preview again'})
            incoming = _validate_snapshot(json.loads(snap[0]), user['role'])
            current = json.loads(row[1]) if row else {'role': user['role'], 'student': {}, 'clients': []}
            if not isinstance(current, dict) or not isinstance(current.get('student'), dict) or not isinstance(current.get('clients'), list):
                raise HTTPException(409, 'Current workspace has an unsupported structure')
            if current.get('role') not in (None, user['role']) or (user['role'] == 'student' and current['clients']):
                raise HTTPException(409, 'Current workspace role does not match account')
            stats = _stats()
            merged = _merge(current, incoming, '', stats)
            merged.pop('pin', None)
            merged['role'] = user['role']
            payload = _canonical(merged)
            if len(payload.encode()) > MAX:
                raise HTTPException(413, 'Merged workspace would exceed the 2 MB limit')
            revision = actual + 1
            if row:
                c.execute('INSERT INTO workspace_history(owner_id,revision,payload) VALUES(?,?,?)', (user['id'], actual, row[1]))
                c.execute('UPDATE workspaces SET revision=?,payload=?,updated_at=CURRENT_TIMESTAMP WHERE owner_id=?', (revision, payload, user['id']))
                c.execute('DELETE FROM workspace_history WHERE owner_id=? AND revision<=?', (user['id'], actual - 20))
            else:
                c.execute('INSERT INTO workspaces(owner_id,revision,payload) VALUES(?,?,?)', (user['id'], revision, payload))
            c.execute('INSERT INTO migration_imports(owner_id,snapshot_id,imported_revision,stats_json) VALUES(?,?,?,?)',
                      (user['id'], key, revision, _canonical(stats)))
            c.commit()
        return {'already_imported': False, 'revision': revision, 'stats': stats}

    return r
