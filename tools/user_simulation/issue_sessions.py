"""Issue short-lived bearer sessions for all 100 synthetic accounts on Staging only."""
from __future__ import annotations
import json, os, secrets, sys, time, hashlib
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
from db import connect
from auth import email_key

def main():
    if os.environ.get("GROWFIT_ENV") != "staging": raise SystemExit("REFUSED: GROWFIT_ENV must equal staging.")
    db_raw=os.environ.get("GROWFIT_DB_PATH","").strip(); marker_raw=os.environ.get("GROWFIT_STAGING_MARKER","").strip(); secrets_raw=os.environ.get("GROWFIT_SIM_SECRETS","").strip()
    if not all((db_raw,marker_raw,secrets_raw)): raise SystemExit("REFUSED: explicit Staging DB, marker and secrets paths required.")
    if not Path(db_raw).expanduser().is_absolute() or not Path(marker_raw).expanduser().is_absolute() or not Path(secrets_raw).expanduser().is_absolute(): raise SystemExit("REFUSED: all safety-gate paths must be absolute.")
    db_path=Path(db_raw).expanduser().resolve(); marker=Path(marker_raw).expanduser().resolve(); manifest_path=Path(secrets_raw).expanduser().resolve()
    if not marker.is_file() or marker.read_text(encoding="utf-8").strip()!="GROWFIT_STAGING_ONLY": raise SystemExit("REFUSED: invalid Staging marker.")
    if marker.parent != db_path.parent: raise SystemExit("REFUSED: Staging marker must be in the same directory as the selected database.")
    if "staging" not in str(db_path).lower(): raise SystemExit("REFUSED: database path must explicitly include staging.")
    if ROOT == manifest_path or ROOT in manifest_path.parents: raise SystemExit("REFUSED: private manifest must be outside the repository.")
    if not manifest_path.is_file(): raise SystemExit("Run seed_accounts.py first.")
    manifest=json.loads(manifest_path.read_text(encoding="utf-8"))
    accounts=manifest.get("accounts", [])
    if len(accounts)!=100 or sum(a.get("role")=="student" for a in accounts)!=70 or sum(a.get("role")=="coach" for a in accounts)!=28 or sum(a.get("role")=="admin" for a in accounts)!=2: raise SystemExit("REFUSED: manifest must contain exactly 70 students, 28 coaches and 2 admins.")
    sessions=[]; now=int(time.time())
    with connect(db_path) as db:
        db.execute("BEGIN IMMEDIATE")
        for account in manifest["accounts"]:
            token=secrets.token_urlsafe(48); token_hash=hashlib.sha256(token.encode()).hexdigest()
            if account["role"]=="admin":
                db.execute("DELETE FROM admin_sessions WHERE admin_id=?",(account["id"],))
                db.execute("INSERT INTO admin_sessions(token_hash,admin_id,expires_at) VALUES(?,?,?)",(token_hash,account["id"],now+3600))
            else:
                db.execute("DELETE FROM sessions WHERE account_id=?",(account["id"],))
                db.execute("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES(?,?,?)",(token_hash,account["id"],now+3600))
            sessions.append({"id":account["id"],"email":account["email"],"role":account["role"],"token":token})
        db.commit()
    path=manifest_path.with_name("sessions.private.json")
    tmp=path.with_suffix(".json.tmp"); tmp.write_text(json.dumps({"created_at":now,"sessions":sessions},indent=2),encoding="utf-8")
    try: os.chmod(tmp,0o600)
    except OSError: pass
    tmp.replace(path)
    try: os.chmod(path,0o600)
    except OSError: pass
    print(f"Issued {len(sessions)} short-lived Staging-only sessions (1 hour).")
    print(f"Private session file: {path}")
    return 0
if __name__=="__main__": raise SystemExit(main())
