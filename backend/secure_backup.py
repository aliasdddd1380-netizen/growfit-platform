"""Operator-only encrypted SQLite backups. Run create regularly via OS scheduler."""
import argparse, os, sqlite3, tempfile
from pathlib import Path
from cryptography.fernet import Fernet
from backup_cli import copy_database

def exclusive_write(path, data):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(fd, 'wb') as f:
            f.write(data); f.flush(); os.fsync(f.fileno())
    except BaseException:
        Path(path).unlink(missing_ok=True); raise

def create(source, destination, key):
    cipher = Fernet(key)
    with tempfile.TemporaryDirectory() as td:
        p = Path(td)/'snapshot.db'
        copy_database(source, p)
        exclusive_write(destination, cipher.encrypt(p.read_bytes()))

def restore(source, destination, key):
    data = Fernet(key).decrypt(Path(source).read_bytes())
    with tempfile.TemporaryDirectory() as td:
        p = Path(td)/'snapshot.db'
        exclusive_write(p, data)
        c = sqlite3.connect(p)
        try:
            if c.execute('PRAGMA integrity_check').fetchall() != [('ok',)]:
                raise ValueError('Invalid database')
            if c.execute('PRAGMA foreign_key_check').fetchone():
                raise ValueError('Invalid foreign keys')
            c.execute('DELETE FROM sessions')
            c.execute('DELETE FROM password_resets')
            c.commit()
        finally:
            c.close()
        copy_database(p, destination)

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['create','restore']); parser.add_argument('source'); parser.add_argument('destination')
    args=parser.parse_args(); key=os.environ['GROWFIT_BACKUP_KEY'].encode()
    (create if args.action=='create' else restore)(args.source,args.destination,key)
    print('Success')
