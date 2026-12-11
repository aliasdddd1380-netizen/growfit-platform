#!/usr/bin/env bash
set -euo pipefail

ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || exit 0
cd "$ROOT"

LOG="/tmp/growfit-backup-watcher.log"
PID_FILE="/tmp/growfit-backup-watcher.pid"
START_LOCK="/tmp/growfit-backup-start.lock"

# postStartCommand and postAttachCommand may run close together. Serialize
# bootstrap and watcher startup so only one process can restore/authorize.
exec 9>"$START_LOCK"
flock 9

# Enable tracked Git hooks in this Codespace (the setting is local to this clone).
git config --local core.hooksPath .githooks
chmod +x .githooks/* tools/backup/start-watcher.sh 2>/dev/null || true

if [ -z "${GROWFIT_BACKUP_KEY:-}" ]; then
  echo "GROWFIT_BACKUP_KEY is not configured. Automatic backups are NOT active." | tee -a "$LOG"
  echo "Add the repository Codespaces secret, then restart this Codespace." | tee -a "$LOG"
  exit 0
fi

# A new Codespace may not have a local writer marker. Bootstrap is fail-closed:
# it restores only a missing DB from a verified encrypted snapshot, or authorizes
# an existing DB only when its consistent SQLite snapshot exactly matches it.
if ! python tools/backup/growfit_backup.py bootstrap-writer >> "$LOG" 2>&1; then
  echo "BACKUP_BOOTSTRAP_BLOCKED: watcher not started; local database was preserved." | tee -a "$LOG"
  exit 0
fi

if ! python tools/backup/growfit_backup.py writer-check >> "$LOG" 2>&1; then
  echo "BACKUP_WRITE_BLOCKED: writer validation failed; watcher not started." | tee -a "$LOG"
  exit 0
fi

if [ -f "$PID_FILE" ]; then
  OLD_PID="$(cat "$PID_FILE" 2>/dev/null || true)"
  if [ -n "$OLD_PID" ] && kill -0 "$OLD_PID" 2>/dev/null; then
    if ps -p "$OLD_PID" -o args= 2>/dev/null | grep -Fq "tools/backup/growfit_backup.py watch"; then
      echo "GrowFit backup watcher already running (PID $OLD_PID)." | tee -a "$LOG"
      exit 0
    fi
  fi
fi

nohup python -u tools/backup/growfit_backup.py watch \
  --interval 10 --settle 45 --periodic 1800 --retention 7 \
  >> "$LOG" 2>&1 < /dev/null &

echo $! > "$PID_FILE"
echo "GrowFit backup watcher started (PID $(cat "$PID_FILE")). Log: $LOG"
