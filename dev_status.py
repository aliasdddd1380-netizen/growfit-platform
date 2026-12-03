"""Read-only local GrowFit live status. Never serves an HTTP endpoint."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import time

ROOT = Path(__file__).resolve().parent


def read_state(path):
    try:
        value = json.loads(path.read_text(encoding='utf-8'))
        return value if isinstance(value, dict) else {}
    except (OSError, ValueError):
        return {}


def snapshot(state, port):
    watch = read_state(state / 'status.json')
    active = read_state(state / 'active.json')
    try:
        from run_dev import healthy
        probe = healthy(port)
    except (OSError, ImportError):
        probe = False
    checked = watch.get('checked_at')
    age = max(0, round(time.time() - checked)) if isinstance(checked, (int, float)) else None
    return {'port': port, 'endpoint_ready': probe,
            'active_sha_recorded': active.get('active_sha'),
            'activation_state_recorded': active.get('state', 'NOT_READY'),
            'candidate_sha': watch.get('attempted_sha'),
            'build_state': watch.get('state', 'UNKNOWN'),
            'last_check_age_seconds': age,
            'build_error': watch.get('error'),
            'activation_error': active.get('error')}


def main():
    key = hashlib.sha256(str(ROOT).encode()).hexdigest()[:12]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--state-dir', type=Path, default=Path(os.environ.get('GF_DEV_STATE_DIR', str(Path.home() / '.growfit-dev' / key))))
    parser.add_argument('--port', type=int, default=int(os.environ.get('GF_DEV_PORT', '8010')))
    parser.add_argument('--json', action='store_true')
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error('Invalid port')
    data = snapshot(args.state_dir, args.port)
    if args.json:
        print(json.dumps(data, indent=2, ensure_ascii=False))
    else:
        print('GrowFit Live Dev | local read-only status')
        for key, val in data.items():
            print(f'{key:28} {val if val is not None else "-"}')
        print('Recorded SHA is not proof of the identity of the responding process.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
