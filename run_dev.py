"""GrowFit Live Dev Server entry point.  Usage: python run_dev.py --port 8010"""
import argparse
import json
import signal
import sys

from dev_server.config import Config
from dev_server.engine import Engine
from dev_server.status import Status


def main(argv=None):
    p = argparse.ArgumentParser(description="GrowFit Live Dev Server")
    p.add_argument("--port", type=int)
    p.add_argument("--host")
    p.add_argument("--branch")
    p.add_argument("--poll-seconds", type=float)
    p.add_argument("--no-auto-pull", action="store_true", help="deploy once, then stop watching Git")
    p.add_argument("--status", action="store_true", help="print status and exit")
    p.add_argument("--retry-failed", action="store_true", help="clear the failed-SHA list and exit")
    args = p.parse_args(argv)
    cfg = Config.from_env(port=args.port, host=args.host, branch=args.branch, poll_seconds=args.poll_seconds,
                          auto_pull=False if args.no_auto_pull else None)
    if args.status or args.retry_failed:
        st = Status(cfg.state_dir)
        if args.retry_failed:
            st.update(failed_shas={}, last_error=None)
        print(json.dumps(st.data, indent=2, ensure_ascii=False))
        return 0
    engine = Engine(cfg)
    try:
        engine.start()
    except (OSError, RuntimeError) as exc:
        print(f"GrowFit dev server cannot start: {exc}", file=sys.stderr)
        return 1
    signal.signal(signal.SIGTERM, lambda *_: engine.stop_event.set())
    try:
        engine.run_forever()
    except KeyboardInterrupt:
        pass
    finally:
        engine.shutdown()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
