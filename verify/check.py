"""Verify the published NextSeat Testnet walkthrough. No wallet or signing key."""
import argparse
from copy import deepcopy
from decimal import Decimal
from hashlib import sha256
import json
from pathlib import Path
import re
import sys

from stellar_sdk import scval, xdr
from receipts import (PublicTestnet, address, deploy_id, envelope, native, parse_receipt,
                      require, transitions)

DATA = Path(__file__).resolve().parents[1] / "site" / "data"
WASM = {
    "panel": "13eda1ac18f41b0c1fbf43d66be62543634f8252f684063541f2a111dab56a7f",
    "registry": "6c0b4a2a8eff0f07ee747ad4070631b191404143c8a72259e5f98ade336f9112",
}
SETUP = "fund upload-panel deploy-panel upload-registry deploy-registry".split()
STEPS = """ari-archive bea-archive ari-garden leave-archive blocked-record skip
leave-garden leave-atlas stale wrong-offer accept-archive no-quorum approve-archive
challenge accept-garden accept-atlas record-archive replay bea-garden approve-garden
cam-atlas approve-atlas record-garden record-atlas""".split()
REJECTIONS = {
    "blocked-record": ("Pending", 8), "skip": ("WrongRank", 4),
    "stale": ("Stale", 3), "wrong-offer": ("WrongRank", 4),
    "no-quorum": ("NoQuorum", 12), "challenge": ("Challenge", 13), "replay": ("Recorded", 15),
}


def unique(pairs):
    data = dict(pairs)
    require(len(data) == len(pairs), "duplicate field in JSON")
    return data


def load(path):
    return json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=unique)


def config(p):
    require((p["version"], p["network"], p["protocol"]) == (1, "stellar:testnet", 30),
            "wrong format, network or protocol")
    require(p["names"] == ["Ari", "Bea", "Cam", "Dee", "Eli", "Flo"], "wrong seat labels")
    require(len(p["order"]) == 6 and len(set([p["admin"], *p["order"]])) == 7,
            "expected six separate reviewers and a relayer")
    require(p["grants"] == ["Civic Archive", "Signal Garden", "Open Atlas"], "unexpected motions")
    require(p["motions"] == [sha256(s.encode()).hexdigest() for s in p["grants"]],
            "motion digests differ from the grant names")
    require(p["masks"] == [3, 5, 5] and p["window"] == 120 and p["delay"] == 6,
            "wrong eligibility, acceptance window or challenge period")
    require(p["panel"] != p["registry"], "contracts must be distinct")
    require(p["wasm"] == WASM, "code hashes differ from the reviewed release")
    return {k: p[k] for k in ("order", "motions", "masks", "window", "delay")}


def initial_state(p):
    cases = [dict(rank=0, pending=False, deadline=0, rev=0, votes=0, ready=0,
                  motion=m, finalized=False) for m in p["motions"]]
    return {"panel": {"round": dict(config=config(p), cases=cases, excluded=[0, 0, 0])},
            "registry": {"panel": p["panel"]}}


def setup_call(entry, ops, meta, p, start):
    ident = entry["id"]
    if ident == "fund":
        require([op.destination for op in ops] == p["order"], "different funded reviewers")
        require(all(Decimal(op.starting_balance) == 100 for op in ops), "wrong funding")
        return
    action, role = ident.split("-")
    op, = ops
    host = op.host_function
    digest = p["wasm"][role]
    if action == "upload":
        require(sha256(host.wasm).hexdigest() == digest, "uploaded WASM hash mismatch")
        require(native(meta.soroban_meta.return_value) == digest, "wrong uploaded WASM ID")
        return
    created = host.create_contract_v2
    require(deploy_id(created, p["admin"]) == p[role], "derived contract ID mismatch")
    require(native(meta.soroban_meta.return_value) == p[role], "wrong deployed contract ID")
    require(created.executable.wasm_hash.hash.hex() == digest, "constructor uses different code")
    args = list(config(p).values()) if role == "panel" else [p["panel"]]
    require([native(v) for v in created.constructor_args] == args, "different constructor args")
    before, after = transitions(meta, p, entry["ledger"])
    require(before == {} and after == {role: start[role]}, "wrong initial instance storage")


def check_call(step, ops, p, signed):
    op, = ops
    call = op.host_function.invoke_contract
    fn, i, rev, rank = (step[k] for k in ("fn", "i", "rev", "rank"))
    require(fn in ("approve", "accept", "leave", "record"), "unexpected function")
    require(type(i) is int and i in range(3), "bad case index")
    args = [scval.to_uint32(i)]
    if fn == "record":
        require(rank is None and step["source"] == p["admin"], "unexpected registry relayer")
        target = p["registry"]
    else:
        require(type(rank) is int and rank in range(6) and p["order"][rank] == step["source"],
                "signer does not own indicated rank")
        target = p["panel"]
        args.append(scval.to_uint32(rank))
    args.append(scval.to_uint32(rev))
    if fn in ("record", "approve"):
        require(step["motion"] == p["motions"][i], "wrong motion")
        args.append(scval.to_bytes(bytes.fromhex(step["motion"])))
    else:
        require(step["motion"] is None, "unexpected motion")
    require(address(call.contract_address) == target, "wrong invocation target")
    require(call.function_name.sc_symbol.decode() == fn and call.args == args, "different contract call")
    if signed and fn != "record":
        auth, = op.auth
        require(auth.credentials.type == xdr.SorobanCredentialsType.SOROBAN_CREDENTIALS_SOURCE_ACCOUNT,
                "unexpected credentials")
        require(auth.root_invocation.function.contract_fn == call, "authorization mismatch")


def rematch(cases, leaving, ledger, window):
    # Independent expected assignments for this exact scenario. After the third
    # withdrawal the only way to fill all three is Eli first, Dee/Flo in either
    # order. Earlier eligibility priority resolves the last two.
    expected = [(3, 0, 0), (3, 5, 0), (4, 3, 5)][leaving]
    for case, holder in zip(cases, expected):
        if holder == case["rank"]:
            continue
        case.update(rank=holder, pending=True, rev=case["rev"] + 1, deadline=ledger + window,
                    votes=case["votes"] & 6, ready=0)


def advance(step, p, state):
    cases = state["panel"]["round"]["cases"]
    i, rank, fn, ledger = (step[k] for k in ("i", "rank", "fn", "ledger"))
    case = cases[i]
    require(step["rev"] == case["rev"] and not case["finalized"], "stale or sealed case")
    if fn == "leave":
        require(case["rank"] == rank == 0, "wrong withdrawing reviewer")
        rematch(cases, i, ledger, p["window"])
    elif fn == "accept":
        require(case["pending"] and rank == case["rank"] and ledger < case["deadline"],
                "invalid offer acceptance")
        case.update(pending=False, deadline=0, rev=case["rev"] + 1)
    elif fn == "approve":
        require(rank in (1, 2) or (rank == case["rank"] and not case["pending"]),
                "unauthorized seat approval")
        bit = 1 << (rank if rank in (1, 2) else 0)
        require(not case["votes"] & bit, "duplicate vote")
        case["votes"] |= bit
    elif fn == "record":
        require(not case["pending"] and case["votes"].bit_count() >= 2 and
                0 < case["ready"] <= ledger and i not in state["registry"], "premature award")
        case["finalized"] = True
        state["registry"][i] = case.copy()
    if not case["pending"] and case["votes"].bit_count() >= 2 and not case["ready"]:
        case["ready"] = ledger + p["delay"]


def rejected(step, evidence, state):
    """Historical simulations can be checked for consistency, never for inclusion."""
    sim = evidence["simulation"]
    require(step["status"] == "REJECTED" and step["tx"] is None and evidence["receipt"] is None,
            "a simulation must not claim a transaction")
    require(step["ledger"] == int(sim["latestLedger"]), "simulation ledger differs")
    name, code = REJECTIONS[step["id"]]
    require((step["error"], step["code"]) == (name, code), "simulation reason differs")
    require(re.search(r"Error\(Contract,\s*#" + str(code) + r"\)", sim["error"]),
            "unexpected RPC contract error")
    case = state["panel"]["round"]["cases"][step["i"]]
    fn = step["fn"]
    match = {
        "Recorded": fn == "record" and step["i"] in state["registry"],
        "Pending": fn == "record" and case["pending"],
        "Stale": step["rev"] != case["rev"],
        "WrongRank": step["rank"] != case["rank"] and step["rev"] == case["rev"],
        "NoQuorum": fn == "record" and not case["pending"] and case["votes"].bit_count() < 2,
        "Challenge": fn == "record" and step["ledger"] < case["ready"],
    }
    require(match[name], "simulation disagrees with the then-current state")


def reads(results, expected, minimum):
    require(len(results) == len(expected) == 3, "expected three reads")
    ledgers = []
    for row, value in zip(results, expected):
        require(not row.get("error") and int(row["latestLedger"]) >= minimum, "stale or failed read")
        result, = row["results"]
        require(native(result["xdr"]) == value, "read result differs from contract state")
        ledgers.append(int(row["latestLedger"]))
    return ledgers


def verify(p, evidence):
    expected = initial_state(p)
    require([i["id"] for i in p["setup"]] == SETUP, "missing or reordered setup")
    require([i["id"] for i in p["steps"]] == STEPS, "missing or reordered decisions")
    last_ledger = 0
    writes, receipts = {}, []
    hashes = set()
    for entry in p["setup"] + p["steps"]:
        ident = entry["id"]
        try:
            row = load(evidence / (ident + ".json"))
            source = entry.get("source", p["admin"])
            ledger = entry["ledger"]
            require(type(ledger) is int and ledger >= last_ledger, "ledger order reversed")
            requests = envelope(row["requestXdr"], source)
            if ident in STEPS:
                check_call(entry, requests, p, signed=False)
            if ident in REJECTIONS:
                rejected(entry, row, expected)
            else:
                require(ledger > last_ledger, "receipt should follow prior activity")
                require(entry["tx"] not in hashes, "receipt reused")
                hashes.add(entry["tx"])
                ops, meta = parse_receipt(entry, row["receipt"], source)
                receipts.append((entry, row["receipt"]))
                if ident != "fund":
                    sim = row["simulation"]
                    require(not sim.get("error") and int(sim["latestLedger"]) < ledger, "bad preflight")
                    require(ops[0].host_function == requests[0].host_function, "preflight differs")
                else:
                    require(ops == requests and row["simulation"] is None, "funding request differs")
                if ident in SETUP:
                    setup_call(entry, ops, meta, p, expected)
                else:
                    require(entry["error"] is None and entry["code"] is None, "success claims an error")
                    check_call(entry, ops, p, signed=True)
                    roles = ["panel", "registry"] if entry["fn"] == "record" else ["panel"]
                    before, after = transitions(meta, p, ledger)
                    require(before == {k: expected[k] for k in roles}, "prior state differs")
                    advance(entry, p, expected)
                    require(after == {k: expected[k] for k in roles}, "written state differs")
                    if entry["fn"] == "record":
                        require(native(meta.soroban_meta.return_value) == expected["registry"][entry["i"]],
                                "registry returned another award")
                    for role in roles:
                        writes[role] = ledger
            last_ledger = ledger
            if ident == "deploy-registry":
                initial = expected["panel"]["round"]["cases"]
                last_ledger = max(reads(load(evidence / "initial.json"), initial, ledger))
            if ident in STEPS:
                cases = expected["panel"]["round"]["cases"]
                require(json.dumps(entry["states"], sort_keys=True) == json.dumps(cases, sort_keys=True),
                        "displayed panel state differs from ledger changes")
                heights = reads(row["reads"], cases, ledger)
                require(heights == entry["readLedgers"], "read heights differ")
                last_ledger = max(heights)
        except Exception as exc:
            raise ValueError(f"{ident}: {exc}") from exc
    final = expected["panel"]["round"]["cases"]
    for observed in (p["final"], p["awards"], [expected["registry"][i] for i in range(3)]):
        require(json.dumps(observed, sort_keys=True) == json.dumps(final, sort_keys=True),
                "published awards do not match the panel and registry")
    require([c["rank"] for c in final] == [4, 3, 5] and all(c["finalized"] for c in final),
            "wrong final roster or incomplete award")
    reads(load(evidence / "awards.json"), final, last_ledger)
    return expected, writes, receipts


def negative_tests(proof, evidence):
    def false_vote(p):
        p["steps"][STEPS.index("leave-archive")]["states"][0]["votes"] |= 1

    def false_receipt(p):
        entry = p["steps"][STEPS.index("blocked-record")]
        entry.update(status="SUCCESS", tx=p["steps"][0]["tx"])

    def false_award(p):
        p["awards"][0]["rank"] = 3

    for change in (false_vote, false_receipt, false_award):
        copy = deepcopy(proof)
        change(copy)
        try:
            verify(copy, evidence)
        except ValueError as exc:
            print(f"Rejected {change.__name__}: {exc}")
        else:
            raise ValueError(f"accepted tampering: {change.__name__}")


def main():
    opts = argparse.ArgumentParser(description=__doc__)
    opts.add_argument("--data", type=Path, default=DATA, help="folder containing proof.json and evidence/")
    opts.add_argument("--online", action="store_true", help="also compare live Testnet receipts and storage")
    opts.add_argument("--negative-tests", action="store_true", help="test tampered in-memory copies")
    args = opts.parse_args()
    proof = load(args.data / "proof.json")
    evidence = args.data / "evidence"
    expected, writes, receipts = verify(proof, evidence)
    print(f"Offline consistency OK: {len(receipts)} signed successes, 0 failed transactions, "
          f"{len(REJECTIONS)} simulation-only rejections, 3 recorded awards.")
    print("Offline checks cannot establish inclusion. Simulations are never transaction receipts.")
    if args.negative_tests:
        negative_tests(proof, evidence)
    if args.online:
        public = PublicTestnet()
        public.check_current(proof, expected, writes)
        for entry, saved in receipts:
            public.check_transaction(entry, saved)
        print(f"Online confirmation OK: {len(receipts)} Testnet receipts matched.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        sys.exit(f"Verification stopped: {exc}")
