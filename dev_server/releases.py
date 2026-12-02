"""Active release bookkeeping and pruning of old healthy releases."""
import shutil

from .builder import release_dir, discard


def prune(cfg, active_sha, history):
    """history: list of healthy SHAs, oldest first. Keeps the newest cfg.keep_releases (always incl. active)."""
    keep = set(history[-cfg.keep_releases:]) | {active_sha}
    root = cfg.state_dir / "releases"
    if not root.exists():
        return
    for child in root.iterdir():
        if child.is_dir() and child.name not in keep:
            discard(cfg, child.name)
            shutil.rmtree(child, ignore_errors=True)
