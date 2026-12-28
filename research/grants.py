"""Offline case analysis of manually coded public minutes. No live votes or identities."""
import argparse
import csv
import json
import sqlite3
from collections import Counter
from contextlib import closing
from itertools import combinations
from pathlib import Path

ROOT = Path(__file__).resolve().parent
APP_PROOF = ROOT.parent / "site" / "data" / "proof.json"
POSITIONS = {"supported", "opposed"}
OUTCOMES = {"approved", "declined", "open"}


def load_inputs():
    with (ROOT / "grant_minutes.csv").open(encoding="utf-8", newline="") as stream:
        rows = list(csv.DictReader(stream))
    for row in rows:
        row["item"] = int(row["item"])
        row["async_label"] = int(row["async_label"])
    controls = json.loads((ROOT / "grant_controls.json").read_text(encoding="utf-8"))
    return rows, controls


def validate(rows, controls):
    if [r["item"] for r in rows] != list(range(1, 17)):
        raise ValueError("Expected the 16 items in the published agenda order")
    if len({r["topic"] for r in rows}) != len(rows):
        raise ValueError("Duplicate grant topic")
    for row in rows:
        if row["h_record"] not in POSITIONS | {"recused", "comment", "unattributed"}:
            raise ValueError("Unexpected coding of H's participation")
        people = row["attributed_reviewers"]
        if len(set(people)) != len(people) or set(people) - set(controls["members"]):
            raise ValueError("Expected one initial per distinct attributed speaker")
        spoke = controls["reviewer"] in people
        if spoke != (row["h_record"] in POSITIONS | {"comment"}):
            raise ValueError("Participation and speaker attribution disagree")
        if row["outcome"] not in OUTCOMES or row["async_label"] not in (0, 1):
            raise ValueError("Unknown outcome or async flag")
    case = controls["zaino"]
    decision = rows[case["item"] - 1]
    if decision["proposal"] != "Zaino" or decision["h_record"] != "recused":
        raise ValueError("The focal recusal is missing")
    supporters = case["explicit_support"]
    if not set(supporters) <= set(decision["attributed_reviewers"]):
        raise ValueError("Unattributed supporter")
    if len(set(supporters)) != len(supporters):
        raise ValueError("Duplicate supporter")


def sqlite_permissions(reviewer, agenda, excluded):
    """A conventional per-proposal allow list, with foreign keys enforced."""
    with closing(sqlite3.connect(":memory:")) as db:
        db.executescript("""
            PRAGMA foreign_keys = ON;
            CREATE TABLE allowed (
                person TEXT NOT NULL, item INTEGER NOT NULL, PRIMARY KEY (person, item)
            );
            CREATE TABLE probes (
                person TEXT NOT NULL, item INTEGER NOT NULL,
                FOREIGN KEY (person, item) REFERENCES allowed(person, item)
            );
        """)
        db.executemany("INSERT INTO allowed VALUES (?, ?)",
                       [(reviewer, i) for i in agenda if i not in excluded])
        for i in agenda:
            try:
                db.execute("INSERT INTO probes VALUES (?, ?)", (reviewer, i))
            except sqlite3.IntegrityError as exc:
                if "FOREIGN KEY" not in str(exc):
                    raise
        return {row[0] for row in db.execute("SELECT item FROM probes")}


def compare_permissions(decided, reviewer):
    # Opposing an item is still evidence that the member participated.
    # Do not infer a ballot from a comment, a collective statement or silence.
    participating = {r["item"] for r in decided if r["h_record"] in POSITIONS}
    excluded = {r["item"] for r in decided if r["h_record"] == "recused"}
    agenda = participating | excluded
    policies = {
        "global_on": agenda,
        "global_off": set(),
        "sqlite_per_item": sqlite_permissions(reviewer, agenda, excluded),
    }
    return {
        "individual_position_items": sorted(participating),
        "recused_items": sorted(excluded),
        "probes": len(agenda),
        "mismatches": {
            name: {
                "wrongly_enabled": sorted(enabled & excluded),
                "wrongly_disabled": sorted(participating - enabled),
            }
            for name, enabled in policies.items()
        },
    }


def meeting_scope(example):
    """A current vote recusal on a grant must meet all three conditions."""
    return (
        example["kind"] == "grant"
        and example["scope"] in ("vote", "discussion_and_vote")
        and example["timing"] == "current"
    )


def analyze(rows, controls):
    validate(rows, controls)
    person = controls["reviewer"]
    decided = [r for r in rows if r["outcome"] != "open"]
    case = controls["zaino"]
    groups = list(combinations(controls["members"], controls["threshold"]))
    remaining = [g for g in groups if person not in g]
    supporters = set(case["explicit_support"])
    return {
        "meeting": controls["meeting"],
        "source": controls["minutes"],
        "agenda": {
            "items": len(rows),
            "outcomes": dict(Counter(r["outcome"] for r in rows)),
            "explicitly_async": sum(r["async_label"] for r in rows),
            "decided": len(decided),
            "decided_items_with_h_remarks": [
                r["item"] for r in decided if person in r["attributed_reviewers"]
            ],
            "h_on_decided_items": dict(Counter(r["h_record"] for r in decided)),
        },
        "authority_test": compare_permissions(decided, person),
        "threshold_model": {
            "seats": len(controls["members"]),
            "threshold": controls["threshold"],
            "request_usd": case["request_usd"],
            "attributed_supporters": len(supporters),
            "named_support_clears_threshold": any(set(g) <= supporters for g in remaining),
            "minimal_coalitions_before": len(groups),
            "minimal_coalitions_after": len(remaining),
            "excluded_coalitions": len(groups) - len(remaining),
        },
        "scope_controls": {
            "current_grant_vote_recusals": [
                row["date"] for row in controls["scope_checks"] if meeting_scope(row)
            ],
            "excluded_from_that_category": [
                row["date"] for row in controls["scope_checks"] if not meeting_scope(row)
            ],
        },
    }


def check_replay(proof):
    """Check scope in a separate fictional Testnet round, without certifying the chain."""
    steps = {s["id"]: s for s in proof["steps"]}
    before = steps["ari-garden"]["states"]
    departure = steps["leave-archive"]
    after = departure["states"]
    if (proof["network"], departure["status"], departure["rank"], departure["i"]) != (
        "stellar:testnet", "SUCCESS", 0, 0
    ):
        raise ValueError("Missing Testnet departure")
    if departure["source"] != proof["order"][0] or not departure["tx"]:
        raise ValueError("Unexpected departing reviewer")
    if before[0]["votes"] != 0b011 or after[0]["votes"] != 0b010 or not after[0]["pending"]:
        raise ValueError("The departing approval was not removed from the first motion")
    if before[1]["votes"] != 0b001 or before[1:] != after[1:]:
        raise ValueError("A departure on one motion changed an unrelated motion")
    for step_id, code in (("blocked-record", 8), ("stale", 3)):
        rejection = steps[step_id]
        if (rejection["status"], rejection["code"], rejection["tx"]) != ("REJECTED", code, None):
            raise ValueError(f"Expected a refused simulation for {step_id}")
    return departure["ledger"]


def verify_grants():
    report = analyze(*load_inputs())
    expected = json.loads((ROOT / "grant_results.json").read_text(encoding="utf-8"))
    if report != expected:
        raise ValueError("The recalculated grant report differs from the published fixture")
    agenda = report["agenda"]
    print(f"ZCG {report['meeting']}: {agenda['items']} agenda items, {agenda['decided']} decisions.")
    print(f"Rechecked {report['authority_test']['probes']} permission probes and 6 scope examples.")
    if APP_PROOF.exists():
        ledger = check_replay(json.loads(APP_PROOF.read_text(encoding="utf-8")))
        print(f"Separate fictional Testnet replay: the unrelated vote survived at ledger {ledger}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--json", action="store_true", help="Calculate and print the full report")
    if parser.parse_args().json:
        print(json.dumps(analyze(*load_inputs()), indent=2))
    else:
        verify_grants()
