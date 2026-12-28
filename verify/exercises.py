"""Validate the two additional operator-run examples, independently of the runner."""
import argparse
from pathlib import Path
import re

from check import load, reads, check_call, SETUP, WASM
from receipts import (PublicTestnet, parse_receipt, transitions, envelope,
                      address, native, require)

ROOT = Path(__file__).resolve().parents[1] / "examples"


def check(path, masks, signed, refused, public):
    p = load(path / "proof.json")
    evidence = path / "evidence"
    require(p["network"] == "stellar:testnet" and p["wasm"] == WASM, "unexpected release")
    require(p["mode"] == "interactive" and p["masks"] == masks, "wrong custom round")
    require([entry["id"] for entry in p["setup"]] == SETUP, "setup order")
    storage, writes, confirmed = {}, {}, {}
    rejections = 0
    for entry in p["setup"] + p["steps"]:
        name = entry["id"]
        require(re.fullmatch(r"[a-z0-9-]+", name), "unexpected filename")
        raw = load(evidence / (name + ".json"))
        source = entry.get("source", p["admin"])
        args = envelope(raw["requestXdr"], source)
        height = entry["ledger"]
        if name not in SETUP:
            if entry["fn"] == "timeout":
                call = args[0].host_function.invoke_contract
                i = entry["i"]
                case = storage["panel"]["round"]["cases"][i]
                require(address(call.contract_address) == p["panel"] and
                        call.function_name.sc_symbol == b"timeout" and
                        [native(x) for x in call.args] == [i,case["rank"],entry["rev"]],
                        "different timeout invocation")
            else:
                check_call(entry, args, p, signed=False)
        if entry["tx"]:
            ops, meta = parse_receipt(entry, raw["receipt"], source)
            require(entry["tx"] not in confirmed, "repeated transaction")
            confirmed[entry["tx"]] = (entry, raw["receipt"])
            if name != "fund":
                require(ops[0].host_function == args[0].host_function, "different signed operation")
            if name.startswith("deploy-") or name not in SETUP:
                before, after = transitions(meta, p, height)
                for key in after:
                    require(before.get(key) == storage.get(key), "unexpected prior state")
                    storage[key], writes[key] = after[key], height
        else:
            rejections += 1
            sim = raw["simulation"]
            require(entry["status"] == "REJECTED" and raw["receipt"] is None and
                    int(sim["latestLedger"]) == height and
                    re.search(r"Error\(Contract,\s*#%d\)" % entry["code"], sim["error"]),
                    "incorrect simulation claim")
        if name not in SETUP:
            cases = storage["panel"]["round"]["cases"]
            require(entry["states"] == cases, "public state differs from recorded write")
            reads(raw["reads"], cases, height)
    require((len(confirmed), rejections) == (signed,refused), "wrong call counts")
    require(p["final"] == storage["panel"]["round"]["cases"], "wrong final state")
    require(storage["panel"]["round"]["config"]["masks"] == masks, "wrong on-chain rules")
    awards = [storage["registry"].get(i) for i in range(3)]
    require(awards == p["awards"] and awards[0]["rank"] == 5 and not any(awards[1:]),
            "unexpected registry result")
    reads(load(evidence/"awards.json"), awards, writes["registry"])
    print(f"{path.name}: {signed} successful receipts, {refused} simulations, one award.")
    if public:
        public.check_current(p, storage, writes)
        for entry, saved in confirmed.values():
            public.check_transaction(entry, saved)
        print(f"{signed} transaction records matched public Testnet.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--online", action="store_true")
    client = PublicTestnet() if parser.parse_args().online else None
    check(ROOT / "browser", [6,5,5], 12, 2, client)
    check(ROOT / "expiry", [6,3,5], 14, 5, client)
