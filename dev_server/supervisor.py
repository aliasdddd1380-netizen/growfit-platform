"""Backend worker lifecycle: internal loopback port, health checks, controlled stop."""
import os
import signal
import socket
import subprocess
import time
import urllib.request


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Worker:
    def __init__(self, cfg, release_path, sha, log_dir):
        self.cfg, self.path, self.sha = cfg, release_path, sha
        self.port = free_port()
        self.proc = None
        self.log_path = log_dir / f"worker-{sha[:12]}.log"

    def start(self, extra_env=None):
        cmd = [part.replace("{port}", str(self.port)) for part in self.cfg.worker_cmd]
        env = {**os.environ, **(extra_env or {}), "GROWFIT_DB_PATH": str(self.cfg.db_path)}
        self.cfg.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.log_path.parent.mkdir(parents=True, exist_ok=True)
        log = open(self.log_path, "ab")
        self.proc = subprocess.Popen(cmd, cwd=self.path / self.cfg.worker_cwd, env=env, stdout=log, stderr=subprocess.STDOUT,
                                     stdin=subprocess.DEVNULL, start_new_session=True)
        log.close()

    def alive(self):
        return self.proc is not None and self.proc.poll() is None

    def _get(self, path):
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{self.port}{path}", timeout=3) as resp:
                return 200 <= resp.status < 300
        except Exception:
            return False

    def healthy(self):
        return self.alive() and self._get(self.cfg.health_path)

    def wait_ready(self):
        deadline = time.time() + self.cfg.ready_timeout
        while time.time() < deadline:
            if not self.alive():
                return False
            if self._get(self.cfg.health_path) and (not self.cfg.ready_path or self._get(self.cfg.ready_path)):
                return True
            time.sleep(0.3)
        return False

    def stop(self):
        if not self.alive():
            return
        try:
            os.killpg(self.proc.pid, signal.SIGTERM)
            self.proc.wait(timeout=10)
        except (ProcessLookupError, subprocess.TimeoutExpired):
            try:
                os.killpg(self.proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
