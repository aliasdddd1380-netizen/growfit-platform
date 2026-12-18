#!/usr/bin/env bash
set -euo pipefail

ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || exit 0
cd "$ROOT"

LOG="/tmp/growfit-codespaces.log"
SERVER_LOCK="/tmp/growfit-server-start.lock"
DB_PATH="${GROWFIT_DB_PATH:-backend/data/growfit.sqlite3}"
if [[ "$DB_PATH" != /* ]]; then
  DB_PATH="$ROOT/$DB_PATH"
fi

# Staging is an independent Codespace and must never join the Development/Production
# single-writer backup channel. Its DB is validated read-only by this dedicated gate.
if [[ "${GROWFIT_ENV:-development}" == "staging" ]]; then
  if ! python tools/staging/preflight.py 2>&1 | tee -a "$LOG"; then
    echo "GrowFit Staging server not started: preflight failed." | tee -a "$LOG"
    exit 1
  fi
  # Staging has its own encryption key, remote branch and writer authorization.
  # Never bootstrap it from the Development backup or authorize a writer silently.
  if [[ -n "${GROWFIT_STAGING_BACKUP_KEY:-}" ]]; then
    if ! bash tools/staging/start-backup-watcher.sh 2>&1 | tee -a "$LOG"; then
      echo "Staging backup watcher is not active; complete the one-time writer authorization in tools/staging/README.fa.md." | tee -a "$LOG"
    fi
  else
    echo "Staging backup is not configured: GROWFIT_STAGING_BACKUP_KEY is missing." | tee -a "$LOG"
  fi
else
  # Restore/verify the existing Development database and start its backup watcher.
  if [[ -f tools/backup/start-watcher.sh ]]; then
    if ! bash tools/backup/start-watcher.sh; then
      echo "GrowFit server not started: backup bootstrap requires attention." | tee -a "$LOG"
      exit 0
    fi
  fi
fi

if [[ ! -s "$DB_PATH" ]]; then
  echo "GrowFit server not started: database is missing and no verified restore completed." | tee -a "$LOG"
  exit 0
fi

# postStartCommand and postAttachCommand can overlap; serialize server startup.
exec 8>"$SERVER_LOCK"
flock 8

SERVER_PATTERN='[r]un_local.py --no-browser --port 8010 --host 0.0.0.0'
if ! pgrep -af "$SERVER_PATTERN" >/dev/null 2>&1; then
  nohup python run_local.py --no-browser --port 8010 --host 0.0.0.0 \
    >> "$LOG" 2>&1 < /dev/null 8>&- &
  echo "GrowFit server launch requested (PID $!)." | tee -a "$LOG"
else
  echo "GrowFit server already running." | tee -a "$LOG"
fi

# Give Uvicorn a short window to start; do not fail Codespace creation if it
# needs investigation, but preserve a useful log for the operator.
for _ in $(seq 1 20); do
  if curl -fsS http://127.0.0.1:8010/api/v1/ready >/dev/null 2>&1; then
    echo "GrowFit ready at http://127.0.0.1:8010" | tee -a "$LOG"
    exit 0
  fi
  sleep 1
done

echo "GrowFit did not become ready within 20 seconds; recent log follows." | tee -a "$LOG"
tail -40 "$LOG" || true
exit 0
