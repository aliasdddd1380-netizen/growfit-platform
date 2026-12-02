"""Persistent status/state (no tokens, personal data or workout content is stored)."""
import json
import os
import threading
import time

STATES = ("IDLE", "FETCHING", "BUILDING", "TESTING", "ACTIVATING", "HEALTHY", "FAILED_CANDIDATE", "KEEP_ACTIVE", "NOT_READY", "BLOCKED")


class Status:
    def __init__(self, state_dir):
        self.dir = state_dir
        self.path = state_dir / "status.json"
        self.log_path = state_dir / "dev_server.log"
        self.lock = threading.Lock()
        self.data = {"state": "NOT_READY", "active_sha": None, "active_port": None, "candidate_sha": None,
                     "last_check": None, "build_result": None, "test_result": None, "last_error": None,
                     "failed_shas": {}, "auto_pull": True}
        state_dir.mkdir(parents=True, exist_ok=True)
        if self.path.exists():
            try:
                self.data.update(json.loads(self.path.read_text(encoding="utf-8")))
            except (OSError, ValueError):
                pass

    def update(self, **kw):
        with self.lock:
            self.data.update(kw)
            tmp = self.path.with_suffix(".tmp")
            tmp.write_text(json.dumps(self.data, indent=2, ensure_ascii=False), encoding="utf-8")
            os.replace(tmp, self.path)

    def get(self, key):
        return self.data.get(key)

    def log(self, message):
        line = time.strftime("%Y-%m-%d %H:%M:%S ") + str(message)
        print(line, flush=True)
        try:
            with open(self.log_path, "a", encoding="utf-8") as fh:
                fh.write(line + "\n")
        except OSError:
            pass
