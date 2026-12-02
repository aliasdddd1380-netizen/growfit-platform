"""Fixed-port TCP gateway. Protocol-agnostic (HTTP, websockets); switches upstream atomically.
Open connections stay on the old worker until they finish; new ones go to the new worker."""
import asyncio
import threading

UNAVAILABLE = (b"HTTP/1.1 503 Service Unavailable\r\nContent-Type: text/plain; charset=utf-8\r\n"
               b"Retry-After: 2\r\nConnection: close\r\nContent-Length: 29\r\n\r\nGrowFit dev server: not ready\n")


class Gateway:
    def __init__(self, host, port):
        self.host, self.port = host, port
        self.upstream = None
        self.loop = None
        self.server = None
        self.error = None
        self._started = threading.Event()

    def set_upstream(self, port):
        self.upstream = port

    async def _pipe(self, reader, writer):
        try:
            while data := await reader.read(65536):
                writer.write(data)
                await writer.drain()
        except (ConnectionError, asyncio.CancelledError, OSError):
            pass
        finally:
            try:
                writer.close()
            except Exception:
                pass

    async def _handle(self, reader, writer):
        port = self.upstream
        if port is None:
            writer.write(UNAVAILABLE)
            try:
                await writer.drain()
            finally:
                writer.close()
            return
        try:
            up_reader, up_writer = await asyncio.open_connection("127.0.0.1", port)
        except OSError:
            writer.write(UNAVAILABLE)
            try:
                await writer.drain()
            finally:
                writer.close()
            return
        await asyncio.gather(self._pipe(reader, up_writer), self._pipe(up_reader, writer))

    def _run(self):
        self.loop = asyncio.new_event_loop()
        asyncio.set_event_loop(self.loop)
        try:
            self.server = self.loop.run_until_complete(asyncio.start_server(self._handle, self.host, self.port))
        except OSError as exc:
            self.error = exc
            self._started.set()
            return
        self._started.set()
        self.loop.run_forever()

    def start(self):
        """Raises OSError with a clear message if the port is busy (never switches port)."""
        threading.Thread(target=self._run, daemon=True, name="gateway").start()
        self._started.wait(10)
        if self.error:
            raise OSError(f"Port {self.port} is already in use or not allowed ({self.error}). "
                          f"The dev server will not switch to another port. Free the port and retry.")

    def stop(self):
        if self.loop and self.server:
            self.loop.call_soon_threadsafe(self.server.close)
            self.loop.call_soon_threadsafe(self.loop.stop)
