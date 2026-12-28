"""Interactive HTTP tests. External calls require an explicit --publish-testnet."""

import http.client
import json
import sys
import threading
import time
import unittest
from unittest.mock import patch

from serve import Handler, server
from stellar.interactive import parse_request

LIVE = __name__ == "__main__" and "--publish-testnet" in sys.argv


class TestRoom(unittest.TestCase):
    def launch(self, enabled=False):
        quiet = patch.object(Handler, "log_message")
        quiet.start()
        self.addCleanup(quiet.stop)
        self.httpd = server(48769 if enabled else 0, enabled)
        self.addCleanup(self.httpd.server_close)
        thread = threading.Thread(target=self.httpd.serve_forever, args=(0.05,), daemon=True)
        thread.start()
        self.addCleanup(self.httpd.shutdown)
        self.port = self.httpd.server_port
        self.headers = {"Content-Type": "application/json",
                        "Origin": f"http://127.0.0.1:{self.port}",
                        "X-NextSeat": self.httpd.jobs.token}

    def request(self, command=None, expected=200, headers=None, path="/api/room"):
        client = http.client.HTTPConnection("127.0.0.1", self.port, timeout=15)
        try:
            body = json.dumps(command) if command is not None else None
            client.request("POST" if body else "GET", path, body=body,
                           headers=self.headers if headers is None else headers)
            reply = client.getresponse()
            payload = json.loads(reply.read())
            self.assertEqual(reply.status, expected, str(payload)[:130])
            return payload
        finally:
            client.close()

    def test_invalid_parameters(self):
        for raw in (b"null", b"{}", b'{"fn":"start","masks":[3,5,true]}',
                    b'{"fn":"start","masks":[3,5,8]}', b'{"fn":"start","masks":[3,5]}',
                    b'{"fn":"start","masks":[3,5,5],"path":"any"}',
                    b'{"fn":"leave","fn":"record","i":0,"rank":null,"rev":0}',
                    b'{"fn":"accept","i":0,"rank":0,"rev":-1}',
                    b'{"fn":"record","i":0,"rank":0,"rev":0}',
                    b'{"fn":"leave","i":1,"rank":null,"rev":3}'):
            with self.assertRaises(ValueError):
                parse_request(raw)

    def test_disabled_and_busy(self):
        self.launch()
        self.assertEqual(self.request()["phase"], "idle")
        command = dict(fn="start", masks=[3, 5, 5])
        self.request(command, 403)
        jobs = self.httpd.jobs
        called = threading.Event()
        jobs.room.worker = lambda cmd: called.set()
        jobs.enabled = True
        self.request(command, 403, {**self.headers, "X-NextSeat": "wrong"})
        self.request(command, 403, {**self.headers, "Origin": "null"})
        self.request(command, 400, {**self.headers, "Content-Type": "text/plain"})
        self.request(dict(fn="approve", i=0, rank=2, rev=0), 409)
        self.request(dict(fn="start", masks=[0, 0, -3]), 400)
        self.assertFalse(called.is_set())
        self.assertEqual(self.request(command, 202)["phase"], "starting")
        self.assertTrue(called.wait(2))
        self.request(command, 409)
        self.assertFalse(jobs.begin())

    def wait(self, ledger=0):
        end = time.monotonic() + 420
        while time.monotonic() < end:
            snapshot = self.request()
            self.assertNotEqual(snapshot["phase"], "error", snapshot.get("problem"))
            if snapshot["phase"] == "ready" and snapshot["ledger"] >= ledger:
                return snapshot
            time.sleep(1)
        self.fail("Timed out waiting for Testnet")

    @unittest.skipUnless(LIVE, "explicit Testnet opt-in required")
    def test_live_decline_and_expiry(self):
        self.launch(True)
        self.request(dict(fn="start", masks=[6, 3, 5]), 202)
        room = self.wait()
        self.assertEqual(room["proof"]["awards"], [None] * 3)
        print("Room", room["proof"]["run"], room["proof"]["panel"], flush=True)

        def act(fn, i, rank, code=None, rev=None):
            nonlocal room
            current = room["states"][i]["rev"]
            self.request(dict(fn=fn, i=i, rank=rank, rev=current if rev is None else rev), 202)
            room = self.wait()
            last = room["last"]
            print(fn, i, rank, last["ledger"], last["tx"] or last["error"], flush=True)
            self.assertEqual(last["code"], code)
            self.assertEqual(last["status"], "REJECTED" if code else "SUCCESS")
            self.assertEqual(last["tx"] is None, bool(code))
            return room["states"][i]

        deadline = act("leave", 1, 0)["deadline"]
        act("timeout", 1, None, 7)
        self.assertEqual(act("leave", 0, 0)["rank"], 4)
        self.assertEqual(act("leave", 0, 4)["rank"], 5)
        act("accept", 0, 4, 4)
        act("accept", 0, 5)
        act("approve", 0, 0, 3, rev=0)
        act("approve", 0, 1)
        ready = act("approve", 0, 5)["ready"]
        act("record", 0, None, 13)
        self.wait(ready)
        self.assertTrue(act("record", 0, None)["finalized"])
        act("record", 0, None, 15)
        self.assertEqual(room["proof"]["awards"], [room["states"][0], None, None])
        self.assertIsNotNone(room["proof"]["preview"]["awards"][0])
        self.wait(deadline)
        self.assertEqual(act("timeout", 1, None)["rank"], 4)
        self.assertFalse(act("accept", 1, 4)["pending"])
        key = room["proof"]["run"]
        evidence = self.request(path=f"/api/runs/{key}/evidence/{room['last']['id']}.json")
        self.assertEqual(evidence["receipt"]["txHash"], room["last"]["tx"])


if __name__ == "__main__":
    if LIVE:
        sys.argv.remove("--publish-testnet")
    unittest.main()
