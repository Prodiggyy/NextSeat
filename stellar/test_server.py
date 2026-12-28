"""Loopback HTTP checks. No public network or Stellar transactions."""

import http.client
import json
import threading
import unittest
from unittest.mock import patch

from serve import Handler, server


class LocalServerTests(unittest.TestCase):
    def setUp(self):
        quiet = patch.object(Handler, "log_message")
        quiet.start()
        self.addCleanup(quiet.stop)
        self.httpd = server(0)
        self.addCleanup(self.httpd.server_close)
        thread = threading.Thread(target=self.httpd.serve_forever, args=(0.05,), daemon=True)
        thread.start()
        self.addCleanup(self.httpd.shutdown)
        self.origin = f"http://127.0.0.1:{self.httpd.server_port}"

    def request(self, method, path, expected, headers=None, body=None):
        client = http.client.HTTPConnection("127.0.0.1", self.httpd.server_port, timeout=5)
        try:
            client.request(method, path, body=body, headers=headers or {})
            response = client.getresponse()
            self.assertEqual(response.status, expected)
            return response.read()
        finally:
            client.close()

    def test_read_only(self):
        self.assertIn(b"NextSeat", self.request("GET", "/", 200))
        state = json.loads(self.request("GET", "/api/status", 200))
        self.assertFalse(state["enabled"])
        self.assertEqual(state["phase"], "idle")
        self.request("POST", "/api/runs", 403,
                     {"Origin": self.origin, "X-NextSeat": state["token"]})

    def test_only_site_files(self):
        for path in ("/../serve.py", "/%2e%2e/serve.py", "/data/..%5c..%5cserve.py",
                     "/.local/runs", "/api/runs/123/proof.json", "/stellar/ledger.py"):
            self.request("GET", path, 404)
        self.request("GET", "/api/status", 403, {"Host": "example.org"})
        self.request("GET", "/api/status", 403, {"Origin": "https://example.org"})

    def test_job_boundaries_with_local_stub(self):
        # Replace the entire worker before enabling the local queue. No SDK
        # import, output directory, network RPC or key generation is involved.
        jobs = self.httpd.jobs
        started = threading.Event()
        jobs.execute = lambda key: started.set()
        jobs.enabled = True
        valid = {"Origin": self.origin, "X-NextSeat": jobs.token}
        for headers in ({}, {"Origin": self.origin}, {"X-NextSeat": jobs.token},
                        {**valid, "X-NextSeat": "wrong"}, {**valid, "Origin": "null"}):
            self.request("POST", "/api/runs", 403, headers)
        self.request("POST", "/api/runs", 400, valid, "{}")
        self.assertFalse(started.is_set())
        state = json.loads(self.request("POST", "/api/runs", 202, valid))
        self.assertTrue(started.wait(timeout=2))
        self.assertRegex(state["run"], r"^[0-9a-f]{24}$")
        self.request("POST", "/api/runs", 409, valid)


if __name__ == "__main__":
    unittest.main()
