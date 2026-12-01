import socket
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from run_local import reserve_port


def test_port_fallback_when_preferred_port_is_busy():
    busy = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    busy.bind(('127.0.0.1', 0))
    busy.listen(1)
    preferred = busy.getsockname()[1]
    listener, selected = reserve_port(preferred)
    try:
        assert selected == preferred + 1
        assert listener.getsockname() == ('127.0.0.1', preferred + 1)
    finally:
        listener.close()
        busy.close()
