#!/usr/bin/env bash
set -euo pipefail

ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || exit 1
cd "$ROOT"

if [[ "${GROWFIT_ENV:-}" != "staging" ]]; then
  echo "REFUSED: this watcher is only for GROWFIT_ENV=staging." >&2
  exit 2
fi
if [[ -z "${GROWFIT_STAGING_BACKUP_KEY:-}" ]]; then
  echo "REFUSED: GROWFIT_STAGING_BACKUP_KEY is not configured as a Codespaces secret." >&2
  exit 2
fi

export GROWFIT_BACKUP_KEY="$GROWFIT_STAGING_BACKUP_KEY"
export GROWFIT_BACKUP_BRANCH="backup/staging-automatic"
export GROWFIT_BACKUP_REPOSITORY="aliasdddd1380-netizen/growfit-platform"

python tools/staging/preflight.py
python tools/backup/growfit_backup.py writer-check

LOG="/tmp/growfit-staging-backup-watcher.log"
PID_FILE="/tmp/growfit-staging-backup-watcher.pid"
LOCK_FILE="/tmp/growfit-staging-backup-start.lock"
exec 9>"$LOCK_FILE"
flock 9

if [[ -f "$PID_FILE" ]]; then
  OLD_PID="$(cat "$PID_FILE" 2>/dev/null || true)"
  if [[ -n "$OLD_PID" ]] && kill -0 "$OLD_PID" 2>/dev/null &&
     ps -p "$OLD_PID" -o args= 2>/dev/null | grep -Fq "tools/backup/growfit_backup.py watch"; then
    echo "GrowFit Staging backup watcher already running (PID $OLD_PID)."
    exit 0
  fi
fi

nohup python -u tools/backup/growfit_backup.py watch \
  --interval 10 --settle 45 --periodic 1800 --retention 7 \
  >> "$LOG" 2>&1 < /dev/null 9>&- &
echo $! > "$PID_FILE"
echo "GrowFit Staging backup watcher started (PID $(cat "$PID_FILE")). Log: $LOG"
