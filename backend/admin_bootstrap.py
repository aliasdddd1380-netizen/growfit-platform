"""Provision the first GrowFit admin out-of-band; never expose public admin registration."""
import os, sys, uuid
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from auth import email_key, password_hash
from db import connect, migrate

db_path = os.environ.get('GROWFIT_DB_PATH', str(Path(__file__).resolve().parent/'data'/'growfit.sqlite3'))
email = os.environ.get('GROWFIT_ADMIN_EMAIL')
password = os.environ.get('GROWFIT_ADMIN_PASSWORD')
if not email or not password or len(password) < 16:
    raise SystemExit('Set GROWFIT_ADMIN_EMAIL and GROWFIT_ADMIN_PASSWORD (at least 16 characters).')
migrate(db_path)
with connect(db_path) as c:
    exists = c.execute('SELECT 1 FROM admin_accounts WHERE email=?', (email_key(email),)).fetchone()
    if exists:
        raise SystemExit('Admin already exists; use the admin password reset procedure.')
    c.execute('INSERT INTO admin_accounts(id,email,password_hash) VALUES(?,?,?)',
              (str(uuid.uuid4()), email_key(email), password_hash(password)))
    c.commit()
print('GrowFit admin provisioned successfully.')
