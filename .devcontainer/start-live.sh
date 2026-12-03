#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
umask 077
state="${GF_DEV_STATE_DIR:-$HOME/.growfit-dev/$(python -c 'import hashlib, pathlib; print(hashlib.sha256(str(pathlib.Path.cwd().resolve()).encode()).hexdigest()[:12])')}"
mkdir -p "$state"
export GF_DEV_STATE_DIR="$state"
# The lock is held by flock for the whole child lifetime, not only at launch.
nohup flock -n "$state/attach.lock" python run_live.py --host 0.0.0.0 >> "$state/launcher.log" 2>&1 </dev/null &
