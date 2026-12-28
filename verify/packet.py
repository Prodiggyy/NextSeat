"""Check a NextSeat V2 receipt independently. Requires stellar-sdk==15.0.0."""
import argparse
import json
import re
import sys
from hashlib import sha256
from pathlib import Path

from stellar_sdk import (Address, Keypair, Network, SorobanServer, StrKey,
                         TransactionEnvelope, scval, xdr)


NETWORK = Network.TESTNET_NETWORK_PASSPHRASE
RPC = "https://soroban-testnet.stellar.org"
CODE = {
    "panel": "13eda1ac18f41b0c1fbf43d66be62543634f8252f684063541f2a111dab56a7f",
    "registry": "6c0b4a2a8eff0f07ee747ad4070631b191404143c8a72259e5f98ade336f9112",
}
SETUP = "fund upload-panel deploy-panel upload-registry deploy-registry".split()
# This profile checks one award in a three-proposal round. Each tuple gives
# the expected contract function, roster rank, revision and simulation error.
STORY = {
    "ari-archive": ("approve", 0, 0, None),
    "bea-archive": ("approve", 1, 0, None),
    "leave-archive": ("leave", 0, 0, None),
    "accept-archive": ("accept", 3, 1, None),
    "approve-archive": ("approve", 3, 2, None),
    "altered-budget": ("record", None, 2, 10),
    "record-archive": ("record", None, 2, None),
    "replay": ("record", None, 2, 15),
}
PACKET_KEYS = {"schema", "round", "index", "title", "version", "scope", "budgetUSD", "policy"}


def need(ok, why):
    if not ok:
        raise ValueError(why)


def unique(fields):
    result = dict(fields)
    need(len(result) == len(fields), "duplicate JSON field")
    return result


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"), object_pairs_hook=unique)


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"),
                      allow_nan=False).encode("utf-8")


def digest(packet):
    return sha256(canonical(packet)).hexdigest()


def same(a, b, why):
    # In particular, JSON true and 1 are different.
    need(canonical(a) == canonical(b), why)


def validate_packets(p, expected_registry):
    need(StrKey.is_valid_contract(expected_registry), "expected a Stellar contract ID for --registry")
    need(p["registry"] == expected_registry, "registry differs from the independently supplied ID")
    need(StrKey.is_valid_contract(p["panel"]) and p["panel"] != expected_registry, "wrong panel")
    same([p["network"], p["version"], p["protocol"]], ["stellar:testnet", 2, 30], "wrong profile")
    need(p["wasm"] == CODE, "unexpected contract release")
    need(len(p["order"]) == 6 and len(set([p["admin"], *p["order"]])) == 7 and
         all(StrKey.is_valid_ed25519_public_key(k) for k in [p["admin"], *p["order"]]),
         "expected six reviewer accounts and a distinct relayer")
    need(p["names"] == ["Ari", "Bea", "Cam", "Dee", "Eli", "Flo"], "different display labels")
    need(p["grants"] == ["Civic Archive", "Signal Garden", "Open Atlas"], "different grant titles")
    policy = dict(masks=[3, 5, 5], order=p["order"], delay=6, window=120, threshold=2)
    for field in ("masks", "window", "delay"):
        same(p[field], policy[field], "different panel " + field)
    need(len(p["packets"]) == 3, "expected three proposal packets")
    for i, packet in enumerate(p["packets"]):
        need(set(packet) == PACKET_KEYS, f"proposal {i} has missing or unknown fields")
        same([packet[k] for k in ("schema", "round", "index", "title", "version")],
             ["nextseat/2", "Open Works 01", i, p["grants"][i], 1], f"wrong proposal {i} identity")
        need(type(packet["scope"]) is str and packet["scope"].strip(), f"empty scope {i}")
        amount = packet["budgetUSD"]
        need(type(amount) is int and 0 < amount < 2**53, "budgetUSD must be positive whole dollars")
        same(packet["policy"], policy, f"proposal {i} policy differs from the review rules")
    need([digest(row) for row in p["packets"]] == p["motions"], "proposal digest mismatch")


def sc(value):
    """Encode our independent model to compare the exact Soroban types and values."""
    if type(value) is bool:
        return scval.to_bool(value)
    if type(value) is int:
        return scval.to_uint32(value)
    if isinstance(value, list):
        return scval.to_vec([sc(v) for v in value])
    if isinstance(value, dict):
        return scval.to_map({(sc(k) if type(k) is int else scval.to_symbol(k)): sc(v)
                             for k, v in value.items()})
    if value is None:
        return scval.to_void()
    if re.fullmatch("[a-f0-9]{64}", value):
        return scval.to_bytes(bytes.fromhex(value))
    return scval.to_address(value)


def initial(p):
    cfg = {key: p[key] for key in ("order", "motions", "masks", "window", "delay")}
    cases = [dict(rank=0, pending=False, deadline=0, rev=0, votes=0, ready=0,
                  motion=m, finalized=False) for m in p["motions"]]
    return {"panel": {"round": dict(config=cfg, cases=cases, excluded=[0, 0, 0])},
            "registry": {"panel": p["panel"]}}


def advance(p, state, action, height):
    case = state["panel"]["round"]["cases"][0]
    fn, rank, rev, _ = STORY[action]
    need(case["rev"] == rev and not case["finalized"], "wrong revision or finalized case")
    if fn == "approve":
        need(rank == case["rank"] or rank == 1, "reviewer does not hold this seat")
        bit = 2 if rank == 1 else 1
        need(not case["pending"] and not case["votes"] & bit, "invalid approval")
        case["votes"] |= bit
        if case["votes"].bit_count() == 2:
            case["ready"] = height + p["delay"]
    elif fn == "leave":
        # Only one vacancy in this walkthrough. Choose the first eligible backup.
        first = next(j for j in range(3) if p["masks"][0] & (1 << j))
        case.update(rank=3+first, pending=True, deadline=height+p["window"],
                    votes=case["votes"] & 6, ready=0, rev=rev+1)
    elif fn == "accept":
        need(case["pending"] and case["rank"] == rank and height < case["deadline"], "wrong offer")
        case.update(pending=False, deadline=0, rev=rev+1)
    else:
        need(0 < case["ready"] <= height and case["votes"] == 3 and not case["pending"],
             "decision lacks two votes or the review window is open")
        case["finalized"] = True
        state["registry"][0] = dict(case)


def parse_envelope(encoded, source, tx=None):
    env = TransactionEnvelope.from_xdr(encoded, NETWORK)
    ops = env.transaction.operations
    need(env.transaction.source.account_id == source and all(op.source is None for op in ops),
         "different transaction or operation source")
    if tx is None:
        need(not env.signatures, "expected unsigned preflight")
    else:
        need(env.hash_hex() == tx and len(env.signatures) == 1, "wrong Testnet hash or signature count")
        Keypair.from_public_key(source).verify(env.hash(), env.signatures[0].signature)
    return ops


def submitted(entry, raw, source):
    receipt, height = raw["receipt"], entry["ledger"]
    need(receipt["status"] == entry["status"] == "SUCCESS", "expected a successful transaction")
    need(receipt["ledger"] == height and receipt["txHash"] == entry["tx"], "receipt mismatch")
    ops = parse_envelope(receipt["envelopeXdr"], source, entry["tx"])
    result = xdr.TransactionResult.from_xdr(receipt["resultXdr"]).result
    need(result.code == xdr.TransactionResultCode.txSUCCESS and len(result.results) == len(ops),
         "unsuccessful transaction result")
    meta = xdr.TransactionMeta.from_xdr(receipt["resultMetaXdr"]).v4
    need(meta and len(meta.operations) == len(ops), "missing operation metadata")
    unsigned = parse_envelope(raw["requestXdr"], source)
    if entry["id"] == "fund":
        need(ops == unsigned and raw["simulation"] is None, "different account setup")
    else:
        sim = raw["simulation"]
        need(not sim.get("error") and int(sim["latestLedger"]) < height, "bad preflight")
        need(len(unsigned) == len(ops) == 1 and unsigned[0].host_function == ops[0].host_function,
             "preflight and signed call differ")
    return ops, meta


def deployment(p, name, ops, meta):
    if name == "fund":
        need([op.destination for op in ops] == p["order"], "funded accounts differ")
        return []
    action, role = name.split("-")
    host = ops[0].host_function
    if action == "upload":
        need(sha256(host.wasm).hexdigest() == CODE[role] and
             meta.soroban_meta.return_value == sc(CODE[role]), "different uploaded code")
        return []
    creation = host.create_contract_v2
    preimage = creation.contract_id_preimage
    need(preimage.from_address.address == Address(p["admin"]).to_xdr_sc_address(), "wrong deployer")
    ident = xdr.HashIDPreimageContractID(xdr.Hash(sha256(NETWORK.encode()).digest()), preimage)
    material = xdr.HashIDPreimage(xdr.EnvelopeType.ENVELOPE_TYPE_CONTRACT_ID, contract_id=ident)
    contract = StrKey.encode_contract(sha256(material.to_xdr_bytes()).digest())
    need(contract == p[role] and meta.soroban_meta.return_value == sc(contract), "deployment ID mismatch")
    need(creation.executable.wasm_hash.hash.hex() == CODE[role], "different executable")
    fields = ("order", "motions", "masks", "window", "delay") if role == "panel" else ("panel",)
    need(creation.constructor_args == [sc(p[k]) for k in fields], "different constructor arguments")
    return [role]


def invocation(p, entry, ops):
    name = entry["id"]
    fn, rank, rev, error = STORY[name]
    same([entry[k] for k in ("fn", "i", "rank", "rev", "code")],
         [fn, 0, rank, rev, error], "different case, rank, function, revision or error")
    args = [0, rev] if rank is None else [0, rank, rev]
    motion = p["motions"][0] if fn in ("approve", "record") else None
    if name == "altered-budget":
        original = p["packets"][0]
        changed = dict(original, budgetUSD=original["budgetUSD"]+1)
        same(entry["packet"], changed, "simulation should change only the budget by one dollar")
        motion = digest(changed)
    if motion is not None:
        args.append(motion)
    need(entry["motion"] == motion, "wrong motion argument")
    operation, = ops
    call = operation.host_function.invoke_contract
    target = p["registry" if rank is None else "panel"]
    need(call.contract_address == Address(target).to_xdr_sc_address() and
         call.function_name.sc_symbol == fn.encode() and call.args == [sc(v) for v in args],
         "invocation does not match expected contract and arguments")
    if rank is not None:
        auth, = operation.auth
        need(auth.credentials.type == xdr.SorobanCredentialsType.SOROBAN_CREDENTIALS_SOURCE_ACCOUNT
             and auth.root_invocation.function.contract_fn == call, "different reviewer authorization")


def instance(p, role, item):
    need(item.contract == Address(p[role]).to_xdr_sc_address() and
         item.key.type == xdr.SCValType.SCV_LEDGER_KEY_CONTRACT_INSTANCE and
         item.durability == xdr.ContractDataDurability.PERSISTENT, "unexpected instance key")
    obj = item.val.instance
    need(obj.executable.wasm_hash.hash.hex() == CODE[role], "wrong instance code")
    return obj.storage


def changes(p, meta, height):
    prior, after = {}, {}
    roles = {p[k]: k for k in CODE}
    for operation in meta.operations:
        for delta in operation.changes.ledger_entry_changes:
            item = delta.created or delta.updated or delta.state
            if not item or not item.data.contract_data:
                continue
            data = item.data.contract_data
            role = roles[Address.from_xdr_sc_address(data.contract).address]
            target = prior if delta.state else after
            need(role not in target, "repeated contract state")
            if not delta.state:
                need(item.last_modified_ledger_seq.uint32 == height, "wrong write ledger")
            target[role] = instance(p, role, data)
    return prior, after


def check_reads(rows, expected, floor):
    need(len(rows) == 3, "missing state reads")
    heights = []
    for raw, value in zip(rows, expected):
        height = int(raw["latestLedger"])
        need(not raw.get("error") and height >= floor, "stale or failed read")
        result, = raw["results"]
        need(xdr.SCVal.from_xdr(result["xdr"]) == sc(value), "saved read differs from the award or panel")
        heights.append(height)
    return heights


def check(receipt, registry):
    need(set(receipt) == {"proof", "evidence"}, "expected a complete V2 receipt")
    p, evidence = receipt["proof"], receipt["evidence"]
    validate_packets(p, registry)
    need([r["id"] for r in p["setup"]] == SETUP and [r["id"] for r in p["steps"]] == list(STORY),
         "incomplete or out-of-order demonstration")
    need(set(evidence) == {*SETUP, *STORY, "initial", "awards"}, "missing or unfamiliar evidence")
    state = initial(p)
    cases = state["panel"]["round"]["cases"]
    receipts, last = {}, 0
    for entry in p["setup"] + p["steps"]:
        name = entry["id"]
        try:
            raw = evidence[name]
            height = entry["ledger"]
            need(type(height) is int and height >= last, "ledger order reversed")
            source, error = p["admin"], None
            if name in STORY:
                _, rank, _, error = STORY[name]
                if rank is not None:
                    source = p["order"][rank]
                need(entry["source"] == source, "different signing account")
            if error is not None:
                need(entry["status"] == "REJECTED" and entry["tx"] is None and raw["receipt"] is None,
                     "a rejected simulation cannot claim inclusion")
                sim = raw["simulation"]
                need(height == int(sim["latestLedger"]) and
                     re.search(r"Error\(Contract,\s*#%d\)" % error, sim["error"]),
                     "different simulation response")
                need(entry["error"] == {10: "BadMotion", 15: "Recorded"}[error], "wrong error label")
                need(0 < cases[0]["ready"] <= height and cases[0]["finalized"] == (error == 15),
                     "wrong phase for the simulated attempt")
                invocation(p, entry, parse_envelope(raw["requestXdr"], source))
            else:
                need(height > last and entry["tx"] not in receipts, "receipt reused or out of order")
                ops, meta = submitted(entry, raw, source)
                receipts[entry["tx"]] = raw["receipt"]
                prior, after = changes(p, meta, height)
                if name in SETUP:
                    need(not prior, "pre-existing deployment")
                    roles = deployment(p, name, ops, meta)
                else:
                    need(entry["error"] is None, "success claims an error")
                    invocation(p, entry, ops)
                    roles = ["panel", "registry"] if name == "record-archive" else ["panel"]
                    need(prior == {k: sc(state[k]).map for k in roles}, "different prior state")
                    advance(p, state, name, height)
                    if name == "record-archive":
                        need(meta.soroban_meta.return_value == sc(cases[0]), "registry returned another case")
                need(after == {k: sc(state[k]).map for k in roles}, "different contract write")
            last = height
            if name == "deploy-registry":
                last = max(check_reads(evidence["initial"], cases, height))
            if name in STORY:
                same(entry["states"], cases, "displayed panel differs from recorded state")
                heights = check_reads(raw["reads"], cases, height)
                same(entry["readLedgers"], heights, "different read ledgers")
                last = max(heights)
        except Exception as exc:
            raise ValueError(f"{name}: {exc}") from exc
    same(p["final"], cases, "different final panel")
    awards = [state["registry"].get(i) for i in range(3)]
    same(p["awards"], awards, "different registry award")
    check_reads(evidence["awards"], awards, last)
    return receipts, state


def comparable_meta(encoded):
    # RPC nodes report different wall-clock runtimes. Keep all writes, events,
    # return values and every diagnostic except that elapsed nanosecond count.
    meta = xdr.TransactionMeta.from_xdr(encoded)
    timing = [scval.to_symbol("core_metrics"), scval.to_symbol("invoke_time_nsecs")]
    for diagnostic in meta.v4.diagnostic_events:
        event = diagnostic.event
        if (event.type == xdr.ContractEventType.DIAGNOSTIC and event.contract_id is None
                and event.body.v0.topics == timing and event.body.v0.data.u64 is not None):
            event.body.v0.data = scval.to_uint64(0)
    return meta.to_xdr_bytes()


def live_snapshot(server, p, state):
    keys = {}
    for role in CODE:
        item = xdr.LedgerKeyContractData(
            Address(p[role]).to_xdr_sc_address(),
            xdr.SCVal(xdr.SCValType.SCV_LEDGER_KEY_CONTRACT_INSTANCE),
            xdr.ContractDataDurability.PERSISTENT)
        keys[role] = xdr.LedgerKey(xdr.LedgerEntryType.CONTRACT_DATA, contract_data=item)
        code = xdr.LedgerKeyContractCode(xdr.Hash(bytes.fromhex(CODE[role])))
        keys[role + "-code"] = xdr.LedgerKey(xdr.LedgerEntryType.CONTRACT_CODE, contract_code=code)
    result = server.get_ledger_entries(list(keys.values()))
    rows = {row.key: xdr.LedgerEntryData.from_xdr(row.xdr) for row in result.entries or []}
    need(set(rows) == {k.to_xdr() for k in keys.values()}, "Testnet storage missing or expired")
    for role, code_hash in CODE.items():
        data = rows[keys[role].to_xdr()].contract_data
        stored = instance(p, role, data)
        code = rows[keys[role + "-code"].to_xdr()].contract_code
        need(sha256(code.code).hexdigest() == code_hash, f"different live {role} WASM")
        # The other two proposals may have progressed since this receipt.
        live = {entry.key: entry.val for entry in stored.sc_map}
        if role == "panel":
            current = scval.from_struct(live[scval.to_symbol("round")])
            original = state["panel"]["round"]
            need(current["config"] == sc(original["config"]), "live panel configuration differs")
            need(current["cases"].vec.sc_vec[0] == sc(original["cases"][0]), "live panel case differs")
        else:
            need(live[scval.to_symbol("panel")] == sc(p["panel"]), "live registry points elsewhere")
            need(live[sc(0)] == sc(state["registry"][0]), "live award differs")
    return result.latest_ledger


def online(p, receipts, state):
    server = SorobanServer(RPC)
    try:
        need(server.get_network().passphrase == NETWORK, "unexpected network")
        height = live_snapshot(server, p, state)
        for tx, saved in receipts.items():
            current = server.get_transaction(tx)
            need(current.status.value == "SUCCESS",
                 f"{tx} unavailable or unsuccessful on Testnet ({current.status.value})")
            need(current.transaction_hash == tx and current.ledger == saved["ledger"]
                 and current.envelope_xdr == saved["envelopeXdr"]
                 and current.result_xdr == saved["resultXdr"]
                 and comparable_meta(current.result_meta_xdr) == comparable_meta(saved["resultMetaXdr"]),
                 f"live receipt differs for {tx}")
        return height
    finally:
        server.close()


def summary(p, total):
    proposal, award = p["packets"][0], p["awards"][0]
    record = next(step for step in p["steps"] if step["id"] == "record-archive")
    print(f"Offline consistency passed for {total} signed Testnet envelopes.")
    print("Saved data cannot establish network inclusion. Simulations are unconfirmed local records.")
    print(f"{proposal['round']} / {proposal['title']} / version {proposal['version']}")
    print("Scope", json.dumps(proposal["scope"], ensure_ascii=False))
    print(f"Declared budget USD {proposal['budgetUSD']:,}. No funds moved by this award.")
    print("Proposal digest", award["motion"])
    print("Panel", p["panel"])
    print("Registry", p["registry"])
    print("Review requires 2 of 3 votes. Offers last 120 ledgers. Quorum starts a 6-ledger wait.")
    for i, row in enumerate(p["packets"]):
        eligible = [p["names"][j+3] for j in range(3) if p["masks"][i] & (1 << j)]
        status = "recorded" if i == 0 else "unrecorded in this receipt"
        print(f"  {i}  {row['title']}  /  eligible backups {', '.join(eligible)}  /  {status}")
    for i, (name, account) in enumerate(zip(p["names"], p["order"])):
        print(f"  rank {i}  {name}  {account}")
    print(f"Case 0 finalized at revision {award['rev']}. Dee and Bea approved. Ari's vote was removed.")
    print(f"Eligible at {award['ready']}, recorded at {record['ledger']}.")
    print("Record transaction", record["tx"])
    print("Two simulations rejected the extra USD 1 (#10) and a second registration (#15).")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("receipt", type=Path, help="portable NextSeat V2 receipt JSON")
    parser.add_argument("--registry", required=True, help="expected registry ID from a separate source")
    parser.add_argument("--online", action="store_true", help="also check the public Stellar Testnet RPC")
    args = parser.parse_args()
    doc = read(args.receipt)
    receipts, state = check(doc, args.registry)
    summary(doc["proof"], len(receipts))
    if args.online:
        height = online(doc["proof"], receipts, state)
        print(f"Testnet confirmed {len(receipts)} transactions and the live award at ledger {height}.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        sys.exit(f"Verification stopped. {exc or type(exc).__name__}")
