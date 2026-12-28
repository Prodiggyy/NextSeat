"""Offline checks for the v2 reviewer policy and the saved Testnet packet."""

import json
import unittest
from copy import deepcopy
from hashlib import sha256

from stellar.packet_run import (
    PASSPHRASE, ROOT, TransactionEnvelope, check_vote, motion, packets,
)


class PacketTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        path = ROOT / "examples" / "packet" / "receipt.json"
        receipt = json.loads(path.read_text(encoding="utf-8"))
        cls.p = receipt["proof"]
        cls.evidence = receipt["evidence"]

    def test_canonical_packet(self):
        p = self.p
        self.assertEqual(p["version"], 2)
        self.assertEqual(p["packets"], packets(p["order"]))
        for packet, expected in zip(p["packets"], p["motions"], strict=True):
            encoded = json.dumps(packet, sort_keys=True, separators=(",", ":"),
                                 ensure_ascii=False).encode("utf-8")
            self.assertEqual(sha256(encoded).hexdigest(), expected)
            self.assertEqual(motion(dict(reversed(tuple(packet.items())))), expected)
            for field, value in (("budgetUSD", 12500.0), ("index", True), ("version", -1)):
                with self.assertRaises(RuntimeError):
                    motion({**packet, field: value})

    def test_policy_and_scope_are_bound(self):
        packet = self.p["packets"][0]
        for path, value in (("scope", "New scope"), ("budgetUSD", 12501),
                            ("version", 2), ("policy.threshold", 1),
                            ("policy.masks", [7, 7, 7]), ("policy.delay", 1),
                            ("policy.order", list(reversed(self.p["order"])))):
            altered = deepcopy(packet)
            obj = altered["policy"] if "." in path else altered
            obj[path.split(".")[-1]] = value
            self.assertNotEqual(motion(altered), motion(packet))

    def test_individual_reviewer_checks(self):
        p = self.p
        packet = p["packets"][0]
        for sid, rank, action in (
            ("ari-archive", 0, ("approve", 0)),
            ("bea-archive", 1, ("approve", 0)),
            ("leave-archive", 0, ("leave", 0)),
            ("accept-archive", 3, ("accept", 1)),
            ("approve-archive", 3, ("approve", 2)),
        ):
            source = p["order"][rank]
            raw = self.evidence[sid]["receipt"]["envelopeXdr"]
            env = TransactionEnvelope.from_xdr(raw, PASSPHRASE)
            env.signatures.clear()
            check_vote(env, source, rank, p["panel"], packet, action)
            for bad in (
                (p["admin"], rank, p["panel"], packet, action),
                (source, rank, p["registry"], packet, action),
                (source, rank, p["panel"], packet, (action[0], 9)),
            ):
                with self.assertRaises(RuntimeError):
                    check_vote(env, *bad)
            if action[0] == "approve":
                with self.assertRaises(RuntimeError):
                    check_vote(env, source, rank, p["panel"], {**packet, "budgetUSD": 12501}, action)

    def test_same_revision_different_budget(self):
        p = self.p
        altered, accepted, duplicate = p["steps"][-3:]
        self.assertEqual(altered["packet"], {**p["packets"][0], "budgetUSD": 12501})
        self.assertEqual(altered["motion"], motion(altered["packet"]))
        self.assertNotEqual(altered["motion"], accepted["motion"])
        self.assertEqual(altered["rev"], accepted["rev"])
        self.assertEqual(altered["source"], accepted["source"])
        self.assertGreaterEqual(altered["ledger"], altered["states"][0]["ready"])
        self.assertEqual(p["awards"], [p["final"][0], None, None])
        self.assertEqual(p["awards"][0]["motion"], p["motions"][0])
        for rejected, code in ((altered, 10), (duplicate, 15)):
            self.assertEqual(rejected["code"], code)
            self.assertIsNone(rejected["tx"])
            self.assertIsNone(self.evidence[rejected["id"]]["receipt"])


if __name__ == "__main__":
    unittest.main()
