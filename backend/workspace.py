"""Owner-only, revisioned workspace snapshots. Not a normalized domain API."""
import json
from fastapi import APIRouter, HTTPException, Request
from auth import current_user
from db import connect
MAX=2*1024*1024

def router(path):
    r=APIRouter(prefix='/api/v1/workspace')
    @r.get('')
    def read(request:Request):
        u=current_user(path,request)
        if request.headers.get('x-growfit-owner',u['id'])!=u['id']: raise HTTPException(403,'Account changed')
        with connect(path) as c:
            row=c.execute('SELECT revision,payload FROM workspaces WHERE owner_id=?',(u['id'],)).fetchone()
        return {'revision':row[0],'data':json.loads(row[1])} if row else {'revision':0,'data':None}
    @r.put('')
    async def write(request:Request):
        u=current_user(path,request)
        if request.headers.get('x-growfit-owner',u['id'])!=u['id']: raise HTTPException(403,'Account changed')
        raw=bytearray()
        async for chunk in request.stream():
            if len(raw)+len(chunk)>MAX: raise HTTPException(413,'Workspace too large')
            raw.extend(chunk)
        try:
            obj=json.loads(raw); rev=obj['revision']; d=obj['data']
            if type(rev) is not int or not 0<=rev<2**53-1: raise ValueError()
            if not isinstance(d,dict) or not isinstance(d.get('student'),dict) or not isinstance(d.get('clients'),list): raise ValueError()
            if d.get('role') not in (None,u['role']) or (u['role']=='student' and d['clients']): raise ValueError()
            if any(not isinstance(x,dict) for x in d['clients']): raise ValueError()
            d.pop('pin',None);d['role']=u['role']; payload=json.dumps(d,ensure_ascii=False,allow_nan=False,separators=(',',':'),sort_keys=True)
        except (ValueError,TypeError,KeyError,RecursionError,UnicodeError): raise HTTPException(422,'Invalid workspace')
        with connect(path) as c:
            c.execute('BEGIN IMMEDIATE')
            row=c.execute('SELECT revision,payload FROM workspaces WHERE owner_id=?',(u['id'],)).fetchone()
            actual=row[0] if row else 0
            if rev!=actual: raise HTTPException(409,detail={'revision':actual,'message':'Revision conflict'})
            if row and row[1]==payload: return {'revision':actual}
            if row: c.execute('INSERT INTO workspace_history(owner_id,revision,payload) VALUES(?,?,?)',(u['id'],actual,row[1]))
            c.execute('INSERT INTO workspaces(owner_id,revision,payload) VALUES(?,?,?) ON CONFLICT(owner_id) DO UPDATE SET revision=excluded.revision,payload=excluded.payload,updated_at=CURRENT_TIMESTAMP',(u['id'],actual+1,payload))
            c.execute('DELETE FROM workspace_history WHERE owner_id=? AND revision<=?',(u['id'],actual-20))
            c.commit()
        return {'revision':actual+1}
    @r.get('/history')
    def history(request:Request):
        u=current_user(path,request)
        if request.headers.get('x-growfit-owner',u['id'])!=u['id']: raise HTTPException(403,'Account changed')
        with connect(path) as c: rows=c.execute('SELECT revision,created_at FROM workspace_history WHERE owner_id=? ORDER BY revision DESC',(u['id'],)).fetchall()
        return [{'revision':a,'created_at':b} for a,b in rows]
    @r.get('/history/{revision}')
    def old(revision:int,request:Request):
        u=current_user(path,request)
        if request.headers.get('x-growfit-owner',u['id'])!=u['id']: raise HTTPException(403,'Account changed')
        with connect(path) as c: row=c.execute('SELECT payload FROM workspace_history WHERE owner_id=? AND revision=?',(u['id'],revision)).fetchone()
        if not row: raise HTTPException(404,'Not found')
        return {'revision':revision,'data':json.loads(row[0])}
    return r
