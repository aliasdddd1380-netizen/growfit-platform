"""Main loop: IDLE -> FETCHING -> BUILDING -> TESTING -> ACTIVATING -> HEALTHY; failures keep the active release."""
import fcntl
import threading
import time

from . import builder, db_safety, git_watch, releases
from .gateway import Gateway
from .status import Status
from .supervisor import Worker


class Engine:
    def __init__(self, cfg):
        self.cfg = cfg
        cfg.state_dir.mkdir(parents=True, exist_ok=True)
        self.status = Status(cfg.state_dir)
        self.status.update(auto_pull=cfg.auto_pull)
        self.gateway = Gateway(cfg.host, cfg.port)
        self.worker = None
        self.history = []
        self.stop_event = threading.Event()
        self.lock = threading.Lock()  # one build at a time
        self.backoff = git_watch.Backoff()
        self._lockfile = None

    def _single_instance(self):
        self._lockfile = open(self.cfg.state_dir / "engine.lock", "w")
        try:
            fcntl.flock(self._lockfile, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            raise RuntimeError("Another dev server engine is already running for this state dir.")

    def start(self):
        self._single_instance()
        self.gateway.start()  # fails loudly if port is busy
        self.status.log(f"gateway listening on :{self.cfg.port}")
        self._resume_active()

    def _resume_active(self):
        sha = self.status.get("active_sha")
        if not sha:
            return
        path = builder.release_dir(self.cfg, sha)
        if not (path / "source").exists() and not path.exists():
            return
        worker = Worker(self.cfg, path, sha, self.cfg.state_dir / "logs")
        worker.start()
        if worker.wait_ready():
            self._swap(worker, sha)
            self.history = [sha]
            self.status.log(f"resumed active release {sha[:12]}")
        else:
            worker.stop()
            self.status.update(state="NOT_READY", last_error="previous active release failed to start")

    def _swap(self, worker, sha):
        old = self.worker
        self.worker = worker
        self.gateway.set_upstream(worker.port)
        self.status.update(active_sha=sha, active_port=worker.port, state="HEALTHY", last_error=None)
        if old:
            threading.Timer(self.cfg.drain_seconds, old.stop).start()

    def deploy(self, sha):
        """Build, test and activate sha. Returns True on success. Never raises; the active release is kept on failure."""
        if not self.lock.acquire(blocking=False):
            return False
        st = self.status
        try:
            st.update(candidate_sha=sha, state="BUILDING", build_result=None, test_result=None)
            st.log(f"candidate {sha[:12]}")
            active = st.get("active_sha")
            changed = git_watch.changed_files(self.cfg.root, active, sha)
            req = db_safety.requirements_changed(changed)
            if req and not self.cfg.allow_requirements_change:
                msg = f"requirements changed ({', '.join(req)}); manual approval needed (GF_DEV_ALLOW_REQ_CHANGE=1)"
                self._fail(sha, msg, blocked=True)
                return False
            path = None
            worker = None
            try:
                path = builder.prepare(self.cfg, sha)
                builder.build(self.cfg, path)
                st.update(build_result="ok", state="TESTING")
                builder.test(self.cfg, path)
                st.update(test_result="ok", state="ACTIVATING")
                worker = Worker(self.cfg, path, sha, self.cfg.state_dir / "logs")
                worker.start()
                if not worker.wait_ready():
                    raise builder.BuildError("candidate worker failed health/ready check")
                try:
                    bk = db_safety.backup(self.cfg.db_path, self.cfg.state_dir)
                    if bk:
                        st.log(f"database backup: {bk.name}")
                except Exception as exc:
                    raise builder.BuildError(f"database backup failed: {exc}")
                self._swap(worker, sha)
                self.history.append(sha)
                releases.prune(self.cfg, sha, self.history)
                st.log(f"activated {sha[:12]}")
                st.update(candidate_sha=None)
                return True
            except builder.BuildError as exc:
                if worker:
                    worker.stop()
                if path is not None:
                    builder.discard(self.cfg, sha)
                phase = "build_result" if st.get("build_result") != "ok" else "test_result"
                st.update(**{phase: "failed"})
                self._fail(sha, str(exc))
                return False
        finally:
            self.lock.release()

    def _fail(self, sha, message, blocked=False):
        st = self.status
        failed = dict(st.get("failed_shas") or {})
        failed[sha] = message[:600]
        st.update(failed_shas=failed, last_error=message[:600], state="BLOCKED" if blocked else "FAILED_CANDIDATE")
        st.log(f"candidate {sha[:12]} rejected: {message[:200]}")
        st.update(state="KEEP_ACTIVE" if st.get("active_sha") else "NOT_READY")
        if st.get("active_sha"):
            st.update(state="IDLE")

    def check_once(self):
        """One poll cycle. Returns wait time until the next one."""
        st = self.status
        st.update(auto_pull=self.cfg.auto_pull)
        if self.worker and not self.worker.alive():
            st.log("active worker died; restarting")
            w = Worker(self.cfg, self.worker.path, self.worker.sha, self.cfg.state_dir / "logs")
            w.start()
            if w.wait_ready():
                self._swap(w, self.worker.sha)
            else:
                w.stop()
                st.update(last_error="active worker restart failed")
        if not self.cfg.auto_pull and st.get("active_sha"):
            return self.cfg.poll_seconds
        try:
            if st.get("state") in ("IDLE", "HEALTHY", "NOT_READY"):
                st.update(state="FETCHING")
            sha = git_watch.fetch_remote_sha(self.cfg)
            self.backoff.ok()
        except git_watch.GitError as exc:
            delay = self.backoff.fail()
            st.update(last_error=f"git: {exc}"[:300], state="IDLE" if st.get("active_sha") else "NOT_READY")
            st.log(f"git error (retry in {delay:.0f}s): {exc}"[:250])
            return max(delay, self.cfg.poll_seconds)
        st.update(last_check=time.strftime("%Y-%m-%dT%H:%M:%S"))
        failed = st.get("failed_shas") or {}
        if sha != st.get("active_sha") and sha not in failed:
            self.deploy(sha)
        elif st.get("state") == "FETCHING":
            st.update(state="HEALTHY" if st.get("active_sha") else "NOT_READY")
        return self.cfg.poll_seconds

    def run_forever(self):
        while not self.stop_event.is_set():
            try:
                wait = self.check_once()
            except Exception as exc:  # never die: the active release must stay up
                self.status.log(f"unexpected error: {exc!r}"[:300])
                wait = self.cfg.poll_seconds
            self.stop_event.wait(wait)

    def shutdown(self):
        self.stop_event.set()
        if self.worker:
            self.worker.stop()
        self.gateway.stop()
        if self._lockfile:
            self._lockfile.close()  # releases the single-instance lock
            self._lockfile = None
