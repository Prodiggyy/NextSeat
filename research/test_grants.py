"""Regression and negative controls for the offline public-minutes analysis."""
import json
import unittest

from grants import APP_PROOF, analyze, check_replay, load_inputs, meeting_scope, sqlite_permissions, verify_grants


class GrantStudy(unittest.TestCase):
    def setUp(self):
        self.rows, self.data = load_inputs()

    def test_published_report_matches(self):
        verify_grants()

    def test_whole_agenda_and_narrower_permission_subset(self):
        result = analyze(self.rows, self.data)
        agenda = result["agenda"]
        self.assertEqual(agenda["items"], 16)
        self.assertEqual(agenda["outcomes"], {"approved": 4, "declined": 7, "open": 5})
        self.assertEqual(agenda["decided"], 11)
        self.assertEqual(agenda["explicitly_async"], 3)
        self.assertEqual(len(agenda["decided_items_with_h_remarks"]), 10)
        test = result["authority_test"]
        self.assertEqual(test["probes"], 6)
        self.assertEqual(test["individual_position_items"], [1, 2, 4, 8, 10])
        self.assertEqual(test["recused_items"], [7])
        self.assertEqual(test["mismatches"]["global_on"]["wrongly_enabled"], [7])
        self.assertEqual(test["mismatches"]["global_off"]["wrongly_disabled"], [1, 2, 4, 8, 10])
        self.assertFalse(any(test["mismatches"]["sqlite_per_item"].values()))

    def test_permissions_follow_configured_exclusion(self):
        self.assertEqual(sqlite_permissions("H", {2, 7, 8}, {7}), {2, 8})
        self.assertEqual(sqlite_permissions("H", {2, 7, 8}, {8}), {2, 7})
        self.assertEqual(sqlite_permissions("H", {2, 7, 8}, {2, 7, 8}), set())

    def test_coalitions_and_no_inference_from_unattributed_reviewers(self):
        model = analyze(self.rows, self.data)["threshold_model"]
        self.assertEqual(model["minimal_coalitions_before"], 10)
        self.assertEqual(model["minimal_coalitions_after"], 4)
        self.assertTrue(model["named_support_clears_threshold"])
        self.data["zaino"]["explicit_support"].pop()
        self.assertFalse(analyze(self.rows, self.data)["threshold_model"]["named_support_clears_threshold"])

    def test_context_filters_do_not_count_role_discussion_or_future_actions(self):
        cases = self.data["scope_checks"]
        self.assertEqual([example["item"] for example in cases if meeting_scope(example)],
                         ["Weekly news show", "UniFFI addenda", "Zaino"])
        self.assertEqual([example["item"] for example in cases if not meeting_scope(example)],
                         ["Security lead", "PGPZ", "ZK AV Club"])

    def test_incomplete_agenda_fails(self):
        with self.assertRaises(ValueError):
            analyze(self.rows[:-1], self.data)

    def test_conflicting_coding_fails(self):
        self.rows[6]["attributed_reviewers"] += "H"
        with self.assertRaises(ValueError):
            analyze(self.rows, self.data)

    def test_unattributed_support_fails(self):
        self.data["zaino"]["explicit_support"].append("G")
        with self.assertRaises(ValueError):
            analyze(self.rows, self.data)

    @unittest.skipUnless(APP_PROOF.exists(), "Run in the full app to check recorded scope")
    def test_clearing_unrelated_vote_fails(self):
        proof = json.loads(APP_PROOF.read_text(encoding="utf-8"))
        self.assertGreater(check_replay(proof), 0)
        departure = next(s for s in proof["steps"] if s["id"] == "leave-archive")
        departure["states"][1]["votes"] = 0
        with self.assertRaisesRegex(ValueError, "unrelated"):
            check_replay(proof)


if __name__ == "__main__":
    unittest.main()
