"""Offline V2 checks. Every modification is to an in-memory copy."""
from copy import deepcopy
from pathlib import Path
import unittest

if __package__:
    from . import packet
else:
    import packet


FILE = Path(__file__).resolve().parents[1] / "examples" / "packet" / "receipt.json"
REGISTRY = "CDB5NEW4BH55VFAR5WAYEU2ZR45KYOW74UKAD6BF7PZCX6KISBFJRBY4"


class ReceiptTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.original = packet.read(FILE)

    def setUp(self):
        self.doc = deepcopy(self.original)
        self.p = self.doc["proof"]
        self.first = self.p["packets"][0]
        self.steps = {step["id"]: step for step in self.p["steps"]}
        self.raw = self.doc["evidence"]

    def rejected(self, message):
        with self.assertRaisesRegex(ValueError, message):
            packet.check(self.doc, REGISTRY)

    def test_real_receipt(self):
        records, state = packet.check(self.doc, REGISTRY)
        self.assertEqual(len(records), 11)
        self.assertEqual(self.first["budgetUSD"], 12500)
        self.assertEqual(self.first["scope"], "Digitize 200 public records and publish an open index.")
        self.assertEqual(state["registry"][0]["votes"], 3)
        self.assertEqual(state["registry"][0]["rank"], 3)
        self.assertEqual(self.p["awards"][1:], [None, None])

    def test_different_expected_registry(self):
        with self.assertRaisesRegex(ValueError, "independently supplied"):
            packet.check(self.doc, self.p["panel"])

    def test_canonical_input(self):
        self.assertEqual(packet.canonical({"z": 1, "a": "café"}), '{"a":"café","z":1}'.encode())
        with self.assertRaisesRegex(ValueError, "duplicate"):
            packet.unique([("budgetUSD", 12500), ("budgetUSD", 12501)])

    def test_change_one_dollar(self):
        self.first["budgetUSD"] += 1
        self.rejected("proposal digest mismatch")

    def test_change_scope_and_recalculate_digest(self):
        self.first["scope"] = "Digitize 20 public records."
        self.p["motions"][0] = packet.digest(self.first)
        self.rejected("different constructor arguments")

    def test_uncommitted_field(self):
        self.first["extra"] = "ignored?"
        self.rejected("missing or unknown fields")

    def test_exact_integer_budget(self):
        for bad in (True, 12500.0, -1, "12500", 2**53):
            with self.subTest(amount=bad):
                self.first["budgetUSD"] = bad
                self.rejected("whole dollars")

    def test_ineligible_backup(self):
        self.first["policy"]["masks"][0] = 5
        self.rejected("policy differs")

    def test_different_reviewer_order(self):
        self.first["policy"]["order"].reverse()
        self.rejected("policy differs")

    def test_different_threshold(self):
        self.first["policy"]["threshold"] = 1
        self.rejected("policy differs")

    def test_copy_aris_vote(self):
        self.steps["accept-archive"]["states"][0]["votes"] |= 1
        self.rejected("displayed panel differs")

    def test_edited_registry_award(self):
        self.p["awards"][0]["rank"] = 4
        self.rejected("different registry award")

    def test_wrong_registry_ledger(self):
        self.steps["record-archive"]["ledger"] += 1
        self.rejected("receipt mismatch")

    def test_different_transaction(self):
        self.raw["record-archive"]["receipt"]["envelopeXdr"] = (
            self.raw["approve-archive"]["receipt"]["envelopeXdr"])
        self.rejected("transaction or operation source")

    def test_simulated_transaction_as_real(self):
        self.steps["altered-budget"].update(status="SUCCESS", tx=self.steps["record-archive"]["tx"])
        self.rejected("simulation cannot claim inclusion")

    def test_wrong_revision_during_simulation(self):
        self.steps["altered-budget"]["rev"] = 1
        self.rejected("different case, rank, function, revision")

    def test_change_both_scope_and_budget_during_simulation(self):
        self.steps["altered-budget"]["packet"]["scope"] += " Extra tasks."
        self.rejected("only the budget")

    def test_unrelated_simulation_failure(self):
        self.raw["altered-budget"]["simulation"]["error"] = "Error(Contract, #13)"
        self.rejected("different simulation response")

    def test_missing_evidence(self):
        del self.raw["leave-archive"]
        self.rejected("missing or unfamiliar evidence")


if __name__ == "__main__":
    unittest.main()
