"""Offline operator utility: SQLite consistent copy; restore only to a new path."""
import argparse, os, sqlite3
from pathlib import Path

def copy_database(source, destination):
    source = Path(source).resolve()
    destination = Path(destination).resolve()

    if not source.is_file():
        raise FileNotFoundError(source)

    fd = os.open(destination, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    os.close(fd)

    src = None
    dst = None

    try:
        src = sqlite3.connect(source.as_uri() + '?mode=ro', uri=True)
        dst = sqlite3.connect(destination)

        src.backup(dst)

        if dst.execute('PRAGMA integrity_check').fetchall() != [('ok',)]:
            raise RuntimeError('Integrity check failed')

        if dst.execute('PRAGMA foreign_key_check').fetchone():
            raise RuntimeError('Foreign key check failed')

    except BaseException:
        if dst is not None:
            dst.close()
            dst = None
        destination.unlink(missing_ok=True)
        raise

    finally:
        if src is not None:
            src.close()
        if dst is not None:
            dst.close()

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('source');p.add_argument('destination');a=p.parse_args();copy_database(a.source,a.destination);print('Verified copy created')
