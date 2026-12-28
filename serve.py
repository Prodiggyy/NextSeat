"""Serve the walkthrough and optional local Testnet sessions."""

import argparse
import json
import mimetypes
import re
import secrets
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

from stellar.interactive import Room, parse_request

ROOT = Path(__file__).resolve().parent
SITE = ROOT / "site"
RUNS = ROOT / ".local" / "runs"
TOTAL = 29
RUN_FILE = re.compile(r"/api/runs/([0-9a-f]{24})/(proof\.json|evidence/[a-z0-9-]+\.json)")


class Rounds:
    """A single worker, independent disposable accounts and a unique folder per job."""

    def __init__(self, enabled):
        self.enabled = enabled
        self.lock = threading.Lock()
        self.token = secrets.token_hex(32)
        self.launched = set()
        self.state = dict(phase="idle", count=0, last="")
        self.room = Room(self, RUNS, ROOT / "artifacts")
        if enabled:
            from stellar.run import SCENARIO, read_wasm
            if len(SCENARIO) + 5 != TOTAL:
                raise RuntimeError("Unexpected scenario length")
            read_wasm(ROOT / "artifacts")
            if RUNS.resolve() != RUNS:
                raise RuntimeError("Refusing a redirected run directory")

    def status(self):
        with self.lock:
            return dict(enabled=self.enabled, token=self.token, total=TOTAL, **self.state)

    def begin(self):
        with self.lock:
            if not self.enabled or self.state["phase"] == "working" or self.room.busy():
                return False
            key = secrets.token_hex(12)
            self.launched.add(key)
            self.state = dict(phase="working", count=0, last="", run=key)
            threading.Thread(target=self.execute, args=(key,), daemon=True).start()
            return True

    def progress(self, item):
        with self.lock:
            self.state["count"] += 1
            self.state["last"] = item["id"]

    def execute(self, key):
        try:
            from stellar.run import Run, execute
            target = RUNS / key
            if target.resolve() != target:
                raise RuntimeError("Refusing a redirected output directory")
            job = Run(target, progress=self.progress)
            try:
                job.fund()
                execute(job, ROOT / "artifacts")
            finally:
                job.sdk.close()
        except Exception as exc:
            print(f"Run {key} stopped: {type(exc).__name__} {str(exc)[:320]}", file=sys.stderr)
            with self.lock:
                self.state.update(phase="error", error=(
                    f"{type(exc).__name__} during Testnet execution. Check the server log. "
                    "A retry starts a fresh round."
                ))
            return
        with self.lock:
            self.state["phase"] = "done"


class Handler(BaseHTTPRequestHandler):
    def respond(self, status, data, media="application/json"):
        if not isinstance(data, bytes):
            data = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", media)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def permitted(self):
        host = f"127.0.0.1:{self.server.server_port}"
        origins = self.headers.get_all("Origin") or []
        return (self.client_address[0] == "127.0.0.1"
                and self.headers.get_all("Host") == [host]
                and (origins == ["http://" + host] or (not origins and self.command != "POST")))

    def reject_post(self, status, message):
        # Return the error immediately. Windows can reset a connection if we
        # close it with an unread body, hiding the response from the client.
        self.respond(status, {"error": message})
        lengths = self.headers.get_all("Content-Length") or []
        if (not self.headers.get("Transfer-Encoding") and len(lengths) == 1
                and re.fullmatch(r"[0-9]{1,4}", lengths[0]) and 0 < int(lengths[0]) <= 512):
            self.connection.settimeout(1)
            try:
                self.rfile.read(int(lengths[0]))
            except OSError:
                pass

    def do_POST(self):
        jobs = self.server.jobs
        if not self.permitted() or not jobs.enabled:
            return self.reject_post(403, "Local Testnet mode required")
        if self.path not in ("/api/runs", "/api/room"):
            return self.reject_post(404, "Unknown route")
        tokens = self.headers.get_all("X-NextSeat") or []
        if len(tokens) != 1 or not secrets.compare_digest(tokens[0].encode(), jobs.token.encode()):
            return self.reject_post(403, "Reload the page and try again")
        if self.path == "/api/room":
            lengths = self.headers.get_all("Content-Length") or []
            if (len(lengths) != 1 or not re.fullmatch(r"[0-9]{1,4}", lengths[0])
                    or not 1 <= int(lengths[0]) <= 512
                    or self.headers.get("Transfer-Encoding")
                    or self.headers.get_content_type() != "application/json"):
                return self.reject_post(400, "Expected a small JSON command")
            try:
                self.connection.settimeout(5)
                command = parse_request(self.rfile.read(int(lengths[0])))
            except (OSError, ValueError):
                return self.respond(400, {"error": "Invalid room command"})
            if not jobs.room.begin(command):
                return self.respond(409, {"error": "Room unavailable for this action"})
            return self.respond(202, jobs.room.status())
        if self.headers.get("Transfer-Encoding") or self.headers.get("Content-Length", "0") != "0":
            return self.reject_post(400, "This endpoint accepts no parameters")
        if not jobs.begin():
            return self.respond(409, {"error": "A round is already running"})
        self.respond(202, jobs.status())

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        if not self.permitted():
            return self.respond(403, {"error": "Use this server's 127.0.0.1 address"})
        try:
            url = urlsplit(self.path)
            if url.scheme or url.netloc:
                raise ValueError
            path = unquote(url.path, errors="strict")
            if path == "/api/status":
                return self.respond(200, self.server.jobs.status())
            if path == "/api/room":
                return self.respond(200, self.server.jobs.room.status())
            match = RUN_FILE.fullmatch(path)
            if match:
                return self.run_file(*match.groups())
            if path == "/":
                path = "/index.html"
            parts = path.split("/")[1:]
            if (not path.startswith("/") or not parts or parts[0] == "api"
                    or any(not re.fullmatch(r"[a-zA-Z0-9_-][a-zA-Z0-9_.-]*", p) for p in parts)):
                raise ValueError
            file = SITE.joinpath(*parts)
            if file.resolve() != file or not file.is_file():
                raise ValueError
            media = mimetypes.guess_type(file.name)[0] or "application/octet-stream"
            if file.suffix == ".js":
                media = "application/javascript"
            return self.respond(200, file.read_bytes(), media)
        except (ValueError, OSError):
            self.respond(404, {"error": "File unavailable"})

    def run_file(self, key, name):
        with self.server.jobs.lock:
            if key not in self.server.jobs.launched:
                raise ValueError
        file = RUNS / key / name
        if file.resolve() != file or not file.is_file():
            raise ValueError
        data = file.read_bytes()
        if name == "proof.json":
            from stellar.preview import template
            data = json.loads(data)
            data["preview"] = template(data) if data.get("registry") else None
        self.respond(200, data)


def server(port, enable_testnet=False):
    jobs = Rounds(enable_testnet)
    httpd = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    httpd.jobs = jobs
    return httpd


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--port", type=int, default=48768)
    args.add_argument("--enable-testnet", action="store_true",
                      help="Allow an explicit browser action to publish fresh Testnet transactions")
    opts = args.parse_args()
    with server(opts.port, opts.enable_testnet) as httpd:
        print(f"NextSeat at http://127.0.0.1:{httpd.server_port}/", flush=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
