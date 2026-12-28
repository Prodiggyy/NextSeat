"""Check the browser's three mask offsets against the SDK offline."""

import json
import struct
import unittest
from base64 import b64decode
from itertools import product
from pathlib import Path

from .preview import _tx, template


class PlanTemplateTests(unittest.TestCase):
    def setUp(self):
        path = Path(__file__).resolve().parents[1] / "site" / "data" / "proof.json"
        self.proof = json.loads(path.read_text(encoding="utf-8"))

    def test_all_assignments(self):
        t = template(self.proof)
        envelope = bytearray(b64decode(t["xdr"]))
        for masks in product(range(8), repeat=3):
            for offset, mask in zip(t["offsets"], masks):
                struct.pack_into(">I", envelope, offset, mask)
            self.assertEqual(envelope, _tx(self.proof, masks), masks)

    def test_invalid_proof(self):
        for change in ({"network": "invalid"}, {"masks": [1, 2]}, {"masks": [3, 8, 1]}):
            with self.assertRaises(ValueError):
                template({**self.proof, **change})

    def test_receipt_preview(self):
        path = Path(__file__).resolve().parents[1] / "site" / "data" / "evidence" / "awards.json"
        raw = json.loads(path.read_text(encoding="utf-8"))
        for stored, query in zip(raw, template(self.proof)["awards"], strict=True):
            self.assertEqual(stored["results"][0]["xdr"], query["expected"])
