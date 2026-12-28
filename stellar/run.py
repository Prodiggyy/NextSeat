"""Deploy two fresh contracts and exercise one deterministic Testnet round."""

import argparse
import re
import secrets
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from stellar_sdk import scval

if __package__:
    from .ledger import Run, capture, check, digest, rpc, simulate, write
else:
    from ledger import Run, capture, check, digest, rpc, simulate, write

U32 = scval.to_uint32
ERRORS = {3: "Stale", 4: "WrongRank", 8: "Pending", 12: "NoQuorum",
          13: "Challenge", 15: "Recorded"}

# id, caption, operation, motion index, reviewer rank (None = public relayer),
# expected contract error (None = sign the successful simulation).
SCENARIO = [
    ("ari-archive", "Ari approves Civic Archive", "approve", 0, 0, None),
    ("bea-archive", "Bea adds the second approval", "approve", 0, 1, None),
    ("ari-garden", "Ari also approves Signal Garden", "approve", 1, 0, None),
    ("leave-archive", "Ari steps away from Civic Archive", "leave", 0, 0, None),
    ("blocked-record", "The registry refuses a pending seat", "record", 0, None, 8),
    ("skip", "Flo cannot skip the offer to Dee", "accept", 0, 5, 4),
    ("leave-garden", "Ari steps away from Signal Garden", "leave", 1, 0, None),
    ("leave-atlas", "A third vacancy changes the first two offers", "leave", 2, 0, None),
    ("stale", "Ari cannot vote with the original revision", "approve", 0, 0, 3),
    ("wrong-offer", "Dee cannot accept Eli's current offer", "accept", 0, 3, 4),
    ("accept-archive", "Eli accepts Civic Archive", "accept", 0, 4, None),
    ("no-quorum", "Bea's approval alone is insufficient", "record", 0, None, 12),
    ("approve-archive", "Eli adds a fresh approval", "approve", 0, 4, None),
    ("challenge", "The review period is still open", "record", 0, None, 13),
    ("accept-garden", "Dee accepts Signal Garden", "accept", 1, 3, None),
    ("accept-atlas", "Flo accepts Open Atlas", "accept", 2, 5, None),
    ("record-archive", "The registry records Civic Archive", "record", 0, None, None),
    ("replay", "A second registration is refused", "record", 0, None, 15),
    ("bea-garden", "Bea approves Signal Garden", "approve", 1, 1, None),
    ("approve-garden", "Dee adds a fresh approval", "approve", 1, 3, None),
    ("cam-atlas", "Cam approves Open Atlas", "approve", 2, 2, None),
    ("approve-atlas", "Flo adds a fresh approval", "approve", 2, 5, None),
    ("record-garden", "The registry records Signal Garden", "record", 1, None, None),
    ("record-atlas", "The registry records Open Atlas", "record", 2, None, None),
]


def decoded(sim):
    check(not sim.get("error") and len(sim.get("results", [])) == 1,
          "Expected one result. " + str(sim.get("error"))[:550])
    return scval.to_native(sim["results"][0]["xdr"])


def case(sim):
    value = decoded(sim)
    if value is not None:
        value["motion"] = value["motion"].hex()
    return value


def motion_bytes(motion):
    return scval.to_bytes(bytes.fromhex(motion))


def deploy(run, name, code, constructor):
    wasm_hash = digest(code)
    run.proof["wasm"][name] = wasm_hash
    upload = run.builder(run.admin).append_upload_contract_wasm_op(code).build()
    evidence = capture(upload, simulate(upload))
    check(decoded(evidence["simulation"]).hex() == wasm_hash, "Unexpected Wasm digest")
    run.send(upload, run.admin, evidence)
    run.add("setup", {"id": "upload-" + name}, evidence)

    create = run.builder(run.admin).append_create_contract_op(
        wasm_hash, run.admin.public_key, constructor, salt=secrets.token_bytes(32)
    ).build()
    evidence = capture(create, simulate(create))
    address = decoded(evidence["simulation"]).address
    run.send(create, run.admin, evidence)
    run.proof[name] = address
    run.add("setup", {"id": "deploy-" + name}, evidence)


def read_cases(run, workers, method, minimum):
    """Read all three cases after inclusion. No other action is started meanwhile."""
    contract = run.proof["panel" if method == "state" else "registry"]

    def read(i):
        tx = run.builder(run.admin).append_invoke_contract_function_op(
            contract, method, [U32(i)]
        ).build()
        for _ in range(12):
            sim = simulate(tx)
            if int(sim["latestLedger"]) >= minimum:
                case(sim)
                return sim
            time.sleep(1)
        raise RuntimeError("Testnet read is behind the last confirmed transaction")

    return list(workers.map(read, range(3)))


def wait_until(ready):
    check(ready > 0, "Missing review deadline")
    for _ in range(90):
        if int(rpc("getHealth")["latestLedger"]) >= ready:
            return
        time.sleep(2)
    raise RuntimeError("Testnet did not advance to the required ledger")


def step(run, workers, states, action):
    sid, label, fn, i, rank, code = action
    proof = run.proof
    prior = states[i]
    rev = 0 if sid == "stale" else prior["rev"]
    if fn == "record" and code is None:
        wait_until(prior["ready"])
    signer = run.admin if rank is None else run.seats[rank]
    contract = proof["registry" if fn == "record" else "panel"]
    args = [U32(i)]
    if rank is not None:
        args.append(U32(rank))
    args.append(U32(rev))
    motion = proof["motions"][i] if fn in ("approve", "record") else None
    if motion:
        args.append(motion_bytes(motion))
    tx = run.builder(signer).append_invoke_contract_function_op(contract, fn, args).build()
    sim = simulate(tx)
    evidence = capture(tx, sim)
    if code is None:
        run.send(tx, signer, evidence)
        minimum = int(evidence["receipt"]["ledger"])
    else:
        # Never broadcast a negative test. Require the expected host error,
        # not a generic network failure, malformed transaction or low fee.
        error = sim.get("error") or ""
        match = re.search(r"Error\(Contract,\s*#(\d+)\)", error)
        check(match and int(match[1]) == code, f"{sid}: expected #{code}, got {error[:500]}")
        minimum = int(sim["latestLedger"])
    reads = read_cases(run, workers, "state", minimum)
    evidence["reads"] = reads
    after = [case(x) for x in reads]
    check(code is None or after == states, f"{sid}: state changed during rejection")
    check([c["motion"] for c in after] == proof["motions"], "Motion identifiers changed")
    if sid == "leave-archive":
        check(after[0]["votes"] == 2 and after[1] == states[1], "Recusal leaked across grants")
    if sid == "leave-atlas":
        check([c["rank"] for c in after] == [4, 3, 5] and all(c["pending"] for c in after),
              "Unexpected assignment")
    if fn == "record" and code is None:
        check(after[i]["finalized"] and case(sim) == after[i], "Record did not seal the case")
    entry = dict(id=sid, label=label, fn=fn, i=i, rank=rank, rev=rev, motion=motion,
                 source=signer.public_key, code=code, error=ERRORS.get(code), states=after,
                 readLedgers=[int(row["latestLedger"]) for row in reads])
    run.add("steps", entry, evidence)
    return after


def read_wasm(folder):
    files = {name: (folder / f"nextseat_{name}.wasm").read_bytes()
             for name in ("panel", "registry")}
    check(all(data.startswith(b"\0asm") for data in files.values()), "Invalid Wasm")
    check(files["panel"] != files["registry"], "Panel and registry must differ")
    return files


def execute(run, wasm_dir):
    files = read_wasm(wasm_dir)
    proof = run.proof
    deploy(run, "panel", files["panel"], [
        scval.to_vec([scval.to_address(key) for key in proof["order"]]),
        scval.to_vec([motion_bytes(m) for m in proof["motions"]]),
        scval.to_vec([U32(mask) for mask in proof["masks"]]),
        U32(proof["window"]), U32(proof["delay"]),
    ])
    deploy(run, "registry", files["registry"], [scval.to_address(proof["panel"])])
    with ThreadPoolExecutor(max_workers=3) as workers:
        reads = read_cases(run, workers, "state", proof["setup"][-1]["ledger"])
        write(run.evidence / "initial.json", reads)
        states = [case(x) for x in reads]
        for action in SCENARIO:
            states = step(run, workers, states, action)
        awards = read_cases(run, workers, "award", proof["steps"][-1]["ledger"])
    write(run.evidence / "awards.json", awards)
    proof["final"] = states
    proof["awards"] = [case(x) for x in awards]
    check(proof["awards"] == states and all(c["finalized"] for c in states),
          "Final panel states and award records disagree")
    run.save()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--wasm-dir", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--publish-testnet", action="store_true",
                        help="Send transactions on public Stellar Testnet using disposable accounts")
    args = parser.parse_args()
    if not args.publish_testnet:
        parser.error("Pass --publish-testnet to create a public Testnet proof")
    read_wasm(args.wasm_dir)
    run = Run(args.output)
    try:
        run.fund()
        execute(run, args.wasm_dir)
    finally:
        run.sdk.close()


if __name__ == "__main__":
    main()
