"""Configuration from environment variables (see README_LIVE_DEV_FA.md)."""
import os
import shlex
import sys
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _env(name, default):
    value = os.environ.get(name)
    return default if value in (None, "") else value


@dataclass
class Config:
    root: Path = ROOT
    host: str = "0.0.0.0"
    port: int = 8010
    remote: str = "origin"
    branch: str = "qa/integrated-phase7.1-staging"
    poll_seconds: float = 20.0
    auto_pull: bool = True
    state_dir: Path = field(default_factory=lambda: Path.home() / ".growfit-dev")
    db_path: Path = None
    keep_releases: int = 3
    drain_seconds: float = 5.0
    ready_timeout: float = 60.0
    health_path: str = "/api/v1/health"
    ready_path: str = "/api/v1/ready"
    build_cmd: list = field(default_factory=lambda: [sys.executable, "source/build.py"])
    test_cmd: list = field(default_factory=lambda: [sys.executable, "-m", "compileall", "-q", "backend"])
    worker_cmd: list = field(default_factory=lambda: [sys.executable, "-m", "uvicorn", "app:app", "--host", "127.0.0.1", "--port", "{port}",
                                                                                  "--proxy-headers", "--forwarded-allow-ips", "127.0.0.1"])
    worker_cwd: str = "backend"
    required_outputs: list = field(default_factory=lambda: ["source/dist"])
    allow_requirements_change: bool = False
    max_attempts: int = 1

    def __post_init__(self):
        self.state_dir = Path(self.state_dir)
        if self.db_path is None:
            self.db_path = Path(self.root) / "backend" / "data" / "growfit.sqlite3"  # existing DB, outside worktrees
        self.db_path = Path(self.db_path).resolve()

    @classmethod
    def from_env(cls, **overrides):
        cfg = cls(
            root=Path(_env("GF_DEV_REPO", ROOT)).resolve(),
            port=int(_env("GF_DEV_PORT", 8010)),
            branch=_env("GF_DEV_BRANCH", "qa/integrated-phase7.1-staging"),
            remote=_env("GF_DEV_REMOTE", "origin"),
            poll_seconds=float(_env("GF_DEV_POLL_SECONDS", 20)),
            auto_pull=_env("GF_DEV_AUTO_PULL", "1") not in ("0", "false", "no"),
            state_dir=Path(_env("GF_DEV_STATE_DIR", Path.home() / ".growfit-dev")),
            keep_releases=int(_env("GF_DEV_KEEP_RELEASES", 3)),
            allow_requirements_change=_env("GF_DEV_ALLOW_REQ_CHANGE", "0") in ("1", "true", "yes"),
        )
        if os.environ.get("GROWFIT_DB_PATH"):
            cfg.db_path = Path(os.environ["GROWFIT_DB_PATH"]).resolve()
        for env, attr in (("GF_DEV_BUILD_CMD", "build_cmd"), ("GF_DEV_TEST_CMD", "test_cmd"), ("GF_DEV_WORKER_CMD", "worker_cmd")):
            if os.environ.get(env):
                setattr(cfg, attr, shlex.split(os.environ[env]))
        for key, value in overrides.items():
            if value is not None:
                setattr(cfg, key, value)
        cfg.__post_init__()
        return cfg
