"""Create the fixed 70/28/2 synthetic account population in an explicitly marked Staging DB."""
from __future__ import annotations
import json, os, secrets, sys, uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
from auth import password_hash, email_key, PRIVACY_POLICY_VERSION
from db import migrate, connect

def require_staging() -> tuple[Path, Path]:
    if os.environ.get("GROWFIT_ENV") != "staging":
        raise SystemExit("REFUSED: GROWFIT_ENV must equal 'staging'.")
    raw_db = os.environ.get("GROWFIT_DB_PATH", "").strip()
    raw_marker = os.environ.get("GROWFIT_STAGING_MARKER", "").strip()
    raw_secrets = os.environ.get("GROWFIT_SIM_SECRETS", "").strip()
    if not raw_db or not raw_marker or not raw_secrets:
        raise SystemExit("REFUSED: explicitly set GROWFIT_DB_PATH, GROWFIT_STAGING_MARKER and GROWFIT_SIM_SECRETS.")
    if not Path(raw_db).expanduser().is_absolute() or not Path(raw_marker).expanduser().is_absolute() or not Path(raw_secrets).expanduser().is_absolute():
        raise SystemExit("REFUSED: all safety-gate paths must be absolute.")
    db_path, marker, secrets_path = Path(raw_db).expanduser().resolve(), Path(raw_marker).expanduser().resolve(), Path(raw_secrets).expanduser().resolve()
    if db_path == Path("/") or not db_path.name.endswith((".sqlite", ".sqlite3", ".db")) or "staging" not in str(db_path).lower():
        raise SystemExit("REFUSED: GROWFIT_DB_PATH must be an explicit SQLite database file.")
    if not marker.is_file() or marker.read_text(encoding="utf-8").strip() != "GROWFIT_STAGING_ONLY":
        raise SystemExit("REFUSED: Staging marker is missing or invalid.")
    if marker.parent != db_path.parent:
        raise SystemExit("REFUSED: Staging marker must be in the same directory as the selected database.")
    if ROOT == secrets_path or ROOT in secrets_path.parents:
        raise SystemExit("REFUSED: secrets manifest must be outside the Git repository.")
    return db_path, secrets_path

def main() -> int:
    db_path, secrets_path = require_staging()
    secrets_path.parent.mkdir(parents=True, exist_ok=True)
    if secrets_path.exists():
        try:
            manifest = json.loads(secrets_path.read_text(encoding="utf-8"))
        except Exception as exc:
            raise SystemExit(f"REFUSED: existing secrets manifest is unreadable: {exc}")
        if manifest.get("version") != 1 or len(manifest.get("accounts", [])) != 100:
            raise SystemExit("REFUSED: existing manifest is not a valid 100-account GUS manifest.")
    else:
        slug = os.environ.get("GROWFIT_SIM_NAMESPACE", "initial").strip().lower()
        if not slug or not slug.replace("-", "").isalnum():
            raise SystemExit("GROWFIT_SIM_NAMESPACE may contain only letters, digits and hyphens.")
        accounts = []
        for role, count, prefix in (("student", 70, "student"), ("coach", 28, "coach"), ("admin", 2, "admin")):
            for index in range(1, count + 1):
                email = f"gus-{slug}-{prefix}-{index:02d}@example.test"
                accounts.append({
                    "id": str(uuid.uuid4()), "email": email, "role": role,
                    "password": secrets.token_urlsafe(32),
                    "first_name": "GrowFit", "last_name": f"QA {prefix.title()} {index:02d}",
                    "phone": f"0912{(7000000 + len(accounts)):07d}",
                    "gender": "unspecified"
                })
        manifest = {"version": 1, "namespace": slug, "counts": {"student":70,"coach":28,"admin":2}, "accounts": accounts}
    if len(manifest["accounts"]) != 100 or sum(1 for a in manifest["accounts"] if a["role"]=="student") != 70 or sum(1 for a in manifest["accounts"] if a["role"]=="coach") != 28 or sum(1 for a in manifest["accounts"] if a["role"]=="admin") != 2:
        raise SystemExit("REFUSED: manifest role distribution must be exactly 70/28/2.")
    tmp = secrets_path.with_suffix(secrets_path.suffix + ".tmp")
    tmp.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    try: os.chmod(tmp, 0o600)
    except OSError: pass
    tmp.replace(secrets_path)
    try: os.chmod(secrets_path, 0o600)
    except OSError: pass

    migrate(db_path)
    created = 0
    with connect(db_path) as db:
        db.execute("BEGIN IMMEDIATE")
        for account in manifest["accounts"]:
            if account["role"] in ("student", "coach"):
                existing = db.execute("SELECT id,role FROM accounts WHERE email=?", (email_key(account["email"]),)).fetchone()
                if existing:
                    if existing[0] != account["id"] or existing[1] != account["role"]:
                        raise RuntimeError(f"Account collision or role mismatch for {account['email']}")
                    continue
                db.execute("INSERT INTO accounts(id,email,password_hash,role,first_name,last_name,phone,gender) VALUES(?,?,?,?,?,?,?,?)",
                    (account["id"], email_key(account["email"]), password_hash(account["password"]), account["role"], account["first_name"], account["last_name"], account["phone"], account["gender"]))
                db.execute("INSERT INTO privacy_consents(account_id,policy_version,source) VALUES(?,?,?)",
                    (account["id"], PRIVACY_POLICY_VERSION, "qa-simulation-seed"))
            else:
                existing = db.execute("SELECT id FROM admin_accounts WHERE email=?", (email_key(account["email"]),)).fetchone()
                if existing:
                    if existing[0] != account["id"]:
                        raise RuntimeError(f"Admin account collision for {account['email']}")
                    continue
                db.execute("INSERT INTO admin_accounts(id,email,password_hash) VALUES(?,?,?)",
                    (account["id"], email_key(account["email"]), password_hash(account["password"])))
            created += 1
        db.commit()
    print(f"GUS accounts ready: 70 students, 28 coaches, 2 admins; newly created={created}.")
    print(f"Private credentials manifest: {secrets_path}")
    print("Database target explicitly marked Staging; Production was not accessed.")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
