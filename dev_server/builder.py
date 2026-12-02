"""Isolated candidate worktree, build and targeted tests. The active release is never modified."""
import os
import shutil
import subprocess

from .git_watch import git, GitError


class BuildError(RuntimeError):
    pass


def release_dir(cfg, sha):
    return cfg.state_dir / "releases" / sha


def _run(cmd, cwd, env, timeout=900):
    try:
        proc = subprocess.run(cmd, cwd=cwd, env=env, capture_output=True, text=True, timeout=timeout)
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise BuildError(f"{cmd[0]} could not run: {exc}") from exc
    if proc.returncode != 0:
        tail = (proc.stdout + proc.stderr).strip()[-600:]
        raise BuildError(f"exit {proc.returncode}: {tail}")


def prepare(cfg, sha):
    path = release_dir(cfg, sha)
    if path.exists():
        discard(cfg, sha)
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        git(cfg.root, "worktree", "add", "--detach", str(path), sha)
    except GitError as exc:
        raise BuildError(str(exc)) from exc
    return path


def build(cfg, path, env=None):
    _run(cfg.build_cmd, path, {**os.environ, **(env or {})})
    for rel in cfg.required_outputs:
        if not (path / rel).exists():
            raise BuildError(f"missing build output: {rel}")


def test(cfg, path, env=None):
    if cfg.test_cmd:
        _run(cfg.test_cmd, path, {**os.environ, **(env or {})})


def discard(cfg, sha):
    path = release_dir(cfg, sha)
    try:
        git(cfg.root, "worktree", "remove", "--force", str(path))
    except GitError:
        shutil.rmtree(path, ignore_errors=True)
        try:
            git(cfg.root, "worktree", "prune")
        except GitError:
            pass
