"""Git helpers: fetch the branch and read its SHA. Never touches the user's working tree."""
import subprocess


class GitError(RuntimeError):
    pass


def git(root, *args, timeout=120):
    try:
        proc = subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True, timeout=timeout)
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise GitError(f"git {args[0]} failed: {exc}") from exc
    if proc.returncode != 0:
        raise GitError(f"git {args[0]} failed: {proc.stderr.strip()[:300]}")
    return proc.stdout.strip()


def fetch_remote_sha(cfg):
    """Fetch the branch and return the remote SHA."""
    git(cfg.root, "fetch", "--quiet", cfg.remote, cfg.branch)
    return git(cfg.root, "rev-parse", "FETCH_HEAD^{commit}")


def changed_files(root, old_sha, new_sha):
    if not old_sha:
        return []
    try:
        return git(root, "diff", "--name-only", old_sha, new_sha).splitlines()
    except GitError:
        return []


class Backoff:
    """Limited exponential backoff for Git/network errors."""

    def __init__(self, base=5.0, cap=300.0):
        self.base, self.cap, self.failures = base, cap, 0

    def fail(self):
        self.failures += 1
        return min(self.cap, self.base * 2 ** (self.failures - 1))

    def ok(self):
        self.failures = 0
