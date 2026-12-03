#!/usr/bin/env bash
# Explicit isolated Codespaces acceptance preview. Never uses the actual account DB.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ "${CODESPACES:-}" != "true" ]; then
  echo "Run this test only in a separate Codespace." >&2
  exit 1
fi
if [ "$(git branch --show-current)" != "feature/live-dev-server-v03-supervisor" ]; then
  echo "Open the Live Dev feature branch first." >&2
  exit 1
fi
umask 077
qa_root="$(mktemp -d "$HOME/.growfit-qa-preview-XXXXXXXX")"
export GROWFIT_DB_PATH="$qa_root/preview.sqlite3"
export GF_DEV_STATE_DIR="$qa_root/state"
export GF_DEV_BRANCH="feature/live-dev-server-v03-supervisor"
(
  cd backend
  python -c 'import os; from db import migrate; migrate(os.environ["GROWFIT_DB_PATH"])'
)
echo "QA only: isolated account database and release state."
echo "Open PRIVATE port 8010 in the Ports tab once Health/Ready are successful."
echo "QA data retained in $qa_root; Ctrl+C stops this preview."
exec python run_live.py --host 0.0.0.0 --port 8010
