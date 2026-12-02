"""Offline, explicit cleanup of registered GrowFit build worktrees; no DB deletion."""
import argparse
from contextlib import ExitStack, contextmanager
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re

from dev_watch import command

ROOT = Path(__file__).resolve().parent
RELEASE_NAME = re.compile(r'([0-9a-f]{12})-[a-z0-9_]{8}')


@contextmanager
def maintenance_lock(state):
    # Both engine and watcher must be stopped; never race an activation or build.
    with ExitStack() as stack:
        for name in ('live.lock', 'watch.lock'):
            lock = stack.enter_context((state / name).open('a'))
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError as exc:
                raise RuntimeError('Stop the live engine and watcher before cleanup') from exc
        yield


def recorded_path(state, name, key, sha_key, required=False):
    path = state / name
    data = json.loads(path.read_text(encoding='utf-8'))
    if not isinstance(data, dict):
        raise RuntimeError('Invalid state record')
    value, sha = data.get(key), data.get(sha_key)
    if value is None and sha is None and not required:
        return None
    if not isinstance(value, str) or not isinstance(sha, str) or not re.fullmatch(r'[0-9a-f]{40}', sha):
        raise RuntimeError('Incomplete release record')
    root = Path(value)
    if root.is_symlink() or root.resolve().parent != state:
        raise RuntimeError('Invalid protected release path')
    root = root.resolve()
    match = RELEASE_NAME.fullmatch(root.name)
    if not match or not root.is_dir() or not sha.startswith(match.group(1)):
        raise RuntimeError('Protected release missing or invalid')
    if command(root, 'git', 'rev-parse', 'HEAD') != sha:
        raise RuntimeError('Protected release SHA mismatch')
    return root


def registered_releases(repo, state):
    raw = command(repo, 'git', 'worktree', 'list', '--porcelain', '-z')
    result = []
    for block in raw.split('\0\0'):
        fields = block.split('\0')
        path = next((x[9:] for x in fields if x.startswith('worktree ')), None)
        sha = next((x[5:] for x in fields if x.startswith('HEAD ')), None)
        if not path or not sha or 'detached' not in fields:
            continue
        if any(x.startswith(('locked', 'prunable')) for x in fields):
            continue
        root = Path(path)
        if root.is_symlink() or root.resolve().parent != state:
            continue
        root = root.resolve()
        match = RELEASE_NAME.fullmatch(root.name)
        if not match or not root.is_dir() or not sha.startswith(match.group(1)):
            continue
        if command(root, 'git', 'rev-parse', 'HEAD') == sha:
            result.append(root)
    return sorted(result, key=lambda p: (p.stat().st_mtime_ns, p.name), reverse=True)


def cleanup(repo, state, keep=3, apply=False):
    repo, state = repo.resolve(), state.resolve()
    if keep < 3:
        raise ValueError('Keep at least three recent releases')
    if state.is_relative_to(repo) or not state.is_dir() or state.stat().st_mode & 0o077:
        raise RuntimeError('Use an existing private state directory outside checkout')
    with maintenance_lock(state):
        active = recorded_path(state, 'active.json', 'active_path', 'active_sha', required=True)
        prepared = recorded_path(state, 'status.json', 'prepared_path', 'prepared_sha')
        releases = registered_releases(repo, state)
        protected = {p for p in (active, prepared) if p is not None}
        if not protected.issubset(releases):
            raise RuntimeError('Protected releases are not registered worktrees; cleanup blocked')
        protected.update(releases[:keep])
        remove = [p for p in releases if p not in protected]
        for path in remove:
            print(('REMOVE ' if apply else 'WOULD REMOVE ') + path.name)
            if apply:
                command(repo, 'git', 'worktree', 'remove', '--force', str(path))
        print(f'{len(remove)} old worktree(s); active/prepared and backups preserved')
        return remove


def main():
    key = hashlib.sha256(str(ROOT).encode()).hexdigest()[:12]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--state-dir', type=Path, default=Path(os.environ.get('GF_DEV_STATE_DIR', str(Path.home() / '.growfit-dev' / key))))
    parser.add_argument('--keep', type=int, default=3)
    parser.add_argument('--apply', action='store_true', help='Delete listed old build worktrees; default is dry run')
    args = parser.parse_args()
    try:
        cleanup(ROOT, args.state_dir, args.keep, args.apply)
    except (OSError, RuntimeError, ValueError) as exc:
        parser.exit(1, f'Cleanup blocked: {exc}\n')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
