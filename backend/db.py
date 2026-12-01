"""Local development persistence. No user data is imported automatically."""
from contextlib import contextmanager
from pathlib import Path
import sqlite3

MIGRATIONS = Path(__file__).resolve().parent / 'migrations'
SCHEMA_VERSION = 11

@contextmanager
def connect(path):
    con = sqlite3.connect(path, timeout=5)
    try:
        con.execute('PRAGMA foreign_keys=ON')
        con.execute('PRAGMA busy_timeout=5000')
        yield con
    finally:
        con.close()

def migrate(path):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with connect(path) as con:
        con.execute('BEGIN IMMEDIATE')
        try:
            version = con.execute('PRAGMA user_version').fetchone()[0]
            if version > SCHEMA_VERSION:
                raise RuntimeError('Database schema newer than server')
            for n in range(version+1, SCHEMA_VERSION+1):
                file = next(MIGRATIONS.glob(f'{n:03d}_*.sql'))
                statement = ''
                for line in file.read_text(encoding='utf-8').splitlines(keepends=True):
                    statement += line
                    if sqlite3.complete_statement(statement):
                        con.execute(statement)
                        statement = ''
                if statement.strip():
                    raise RuntimeError('Incomplete migration')
                con.execute(f'PRAGMA user_version={n}')
            con.commit()
        except Exception:
            con.rollback()
            raise
