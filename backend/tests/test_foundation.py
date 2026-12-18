import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import sqlite3
import pytest
from fastapi.testclient import TestClient
from app import create_app
from db import connect,migrate

@pytest.fixture
def database(tmp_path):
    p=tmp_path/'test.sqlite3'; migrate(p); return p

def seed(con):
    con.executemany('INSERT INTO accounts(id,email,password_hash,role) VALUES(?,?,?,?)', [('c','c@example.invalid','test-only','coach'),('s','s@example.invalid','test-only','student')])

def test_migrate_twice(database):
    migrate(database)
    with connect(database) as c: assert c.execute('PRAGMA user_version').fetchone()==(12,)

def test_health_and_ready(database):
    with TestClient(create_app(database)) as c:
        assert c.get('/api/v1/health').json()=={'status':'ok'}
        assert c.get('/api/v1/ready').json()=={'status':'ready','schema_version':12}

def test_csp_report_only_policy_is_present_without_replacing_enforced_baseline(database):
    with TestClient(create_app(database)) as c:
        response = c.get('/api/v1/health')
        assert response.status_code == 200
        enforced = response.headers['content-security-policy']
        candidate = response.headers['content-security-policy-report-only']
        assert "frame-ancestors 'none'" in enforced
        assert "object-src 'none'" in enforced
        for directive in (
            "default-src 'self'",
            "script-src 'self'",
            "style-src 'self' 'unsafe-inline'",
            "img-src 'self' data: blob: https:",
            "connect-src 'self' https: wss:",
            "worker-src 'self' blob:",
            "form-action 'self'",
        ):
            assert directive in candidate
        assert "unsafe-eval" not in candidate

def test_no_private_endpoint(database):
    with TestClient(create_app(database)) as c:
        for p in ['accounts','documents','students','register','login']:
            assert c.get('/api/v1/'+p).status_code==404

def test_unique_email(database):
    with connect(database) as c:
        seed(c)
        with pytest.raises(sqlite3.IntegrityError): c.execute("INSERT INTO accounts(id,email,password_hash,role,created_at,disabled_at) VALUES('x','C@example.invalid','test-only','coach',CURRENT_TIMESTAMP,NULL)")

def test_invalid_role(database):
    with connect(database) as c:
        with pytest.raises(sqlite3.IntegrityError): c.execute("INSERT INTO accounts(id,email,password_hash,role) VALUES('x','x@example.invalid','test-only','admin')")

def test_link_roles(database):
    with connect(database) as c:
        seed(c)
        c.execute("INSERT INTO coach_student_links(coach_id,student_id,status) VALUES('c','s','active')")
        with pytest.raises(sqlite3.IntegrityError): c.execute("INSERT INTO coach_student_links(coach_id,student_id,status) VALUES('s','c','active')")

def test_document_fk(database):
    with connect(database) as c:
        with pytest.raises(sqlite3.IntegrityError): c.execute("INSERT INTO private_documents(owner_id,document_id,kind,payload) VALUES('missing','d','profile','{}')")

@pytest.mark.parametrize('payload',['invalid','[]','null'])
def test_document_json(database,payload):
    with connect(database) as c:
        seed(c)
        with pytest.raises(sqlite3.IntegrityError): c.execute("INSERT INTO private_documents(owner_id,document_id,kind,payload) VALUES('s','d','profile',?)",(payload,))

def test_persistence(database):
    with connect(database) as c:
        seed(c); c.execute("INSERT INTO private_documents(owner_id,document_id,kind,payload) VALUES('s','d','training_plan','{}')"); c.commit()
    migrate(database)
    with connect(database) as c: assert c.execute('SELECT revision FROM private_documents').fetchone()==(1,)

def test_newer_schema_refused(database):
    with connect(database) as c: c.execute('PRAGMA user_version=99')
    with pytest.raises(RuntimeError): migrate(database)

def test_readiness_failure(database):
    with TestClient(create_app(database)) as client:
        with connect(database) as c: c.execute('DROP TABLE private_documents'); c.commit()
        r=client.get('/api/v1/ready'); assert r.status_code==503 and r.json()=={'status':'unavailable'}


def test_upgrade_schema5_to6_preserves_accounts_and_snapshots(tmp_path, monkeypatch):
    import db
    path = tmp_path / 'schema5.sqlite3'
    monkeypatch.setattr(db, 'SCHEMA_VERSION', 5)
    migrate(path)
    with connect(path) as c:
        c.execute("INSERT INTO accounts(id,email,password_hash,role) VALUES('coach','coach@example.invalid','hash','coach')")
        c.execute("INSERT INTO private_documents(owner_id,document_id,kind,payload) VALUES('coach','snapshot-1','legacy_import','{}')")
        c.commit()
    monkeypatch.setattr(db, 'SCHEMA_VERSION', 6)
    migrate(path)
    with connect(path) as c:
        assert c.execute('PRAGMA user_version').fetchone() == (6,)
        assert c.execute('SELECT id FROM accounts').fetchall() == [('coach',)]
        assert c.execute('SELECT document_id FROM private_documents').fetchall() == [('snapshot-1',)]
        c.execute("INSERT INTO migration_imports(owner_id,snapshot_id,imported_revision,stats_json) VALUES('coach','snapshot-1',1,'{}')")
        c.commit()
        assert c.execute('SELECT snapshot_id FROM migration_imports').fetchall() == [('snapshot-1',)]


def test_admin_has_strict_enforced_csp_and_no_inline_script(database):
    from html.parser import HTMLParser
    class Scripts(HTMLParser):
        scripts = []
        def handle_starttag(self, tag, attrs):
            if tag == 'script':
                self.scripts.append(dict(attrs))
            assert not any(k.startswith('on') for k, _ in attrs)
    with TestClient(create_app(database)) as c:
        r = c.get('/admin.html')
        assert r.status_code == 200
        csp = r.headers['content-security-policy']
        assert "default-src 'none'" in csp and "script-src 'self'" in csp
        assert "script-src-attr 'none'" in csp and "connect-src 'self'" in csp
        assert 'unsafe-inline' not in csp and 'unsafe-eval' not in csp
        parser = Scripts(); parser.feed(r.text)
        assert parser.scripts and all(a.get('src') == '/admin.js' for a in parser.scripts)


def test_trusted_inline_scripts_receive_unique_nonce_per_response(database):
    import re
    from html.parser import HTMLParser
    class Scripts(HTMLParser):
        def __init__(self):
            super().__init__(); self.scripts=[]
        def handle_starttag(self, tag, attrs):
            if tag == 'script': self.scripts.append(dict(attrs))
    with TestClient(create_app(database)) as c:
        nonces=[]
        for page in ('login.html','index.html','form.html','sport.html','login.html'):
            r = c.get('/'+page)
            assert r.status_code == 200
            nonce = re.search(r"'nonce-([A-Za-z0-9_-]+)'", r.headers['content-security-policy-report-only']).group(1)
            nonces.append(nonce)
            parser=Scripts(); parser.feed(r.text)
            inline=[a for a in parser.scripts if 'src' not in a]
            assert all(a.get('nonce')==nonce for a in inline), page
        assert len(set(nonces))==len(nonces)


def test_server_bootstrap_json_cannot_close_script():
    import json
    from app import script_json
    payload={'name':'</script><script>alert(1)</script>&'}
    encoded=script_json(payload)
    assert '<' not in encoded and '>' not in encoded and '&' not in encoded
    assert json.loads(encoded)==payload
