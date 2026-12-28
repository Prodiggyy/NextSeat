"""Generate the NextSeat v2 packet proof on public Stellar Testnet.

From the project root, run
python -B stellar/packet_run.py --publish-testnet --output .local/new-packet.json

The three acting reviewer processes each own one disposable key. The operator
controls all of them. Process separation does not prove independent humans.
"""

import argparse
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
import json
import multiprocessing
from pathlib import Path
import re
import tempfile

from stellar_sdk import Address, Keypair, TransactionEnvelope, scval, xdr
from stellar_sdk.soroban_rpc import SimulateTransactionResponse

if __package__:
    from .ledger import PASSPHRASE, Run, capture, check, digest, simulate, write
    from .run import U32, case, deploy, motion_bytes, read_cases, read_wasm, step, wait_until
else:
    from ledger import PASSPHRASE, Run, capture, check, digest, simulate, write
    from run import U32, case, deploy, motion_bytes, read_cases, read_wasm, step, wait_until

ROOT = Path(__file__).resolve().parents[1]
WASM = {
    "panel": "13eda1ac18f41b0c1fbf43d66be62543634f8252f684063541f2a111dab56a7f",
    "registry": "6c0b4a2a8eff0f07ee747ad4070631b191404143c8a72259e5f98ade336f9112",
}
GRANTS = (
    ("Civic Archive", "Digitize 200 public records and publish an open index.", 12500),
    ("Signal Garden", "Install 12 air quality sensors and release monthly readings.", 8600),
    ("Open Atlas", "Map 40 accessible transit stops and publish the survey data.", 7200),
)
ROLES = {
    0: (("approve", 0), ("leave", 0)),
    1: (("approve", 0),),
    3: (("accept", 1), ("approve", 2)),
}


def packets(order):
    check(len(order) == len(set(order)) == 6, "Six distinct reviewer addresses required")
    return [
        dict(schema="nextseat/2", round="Open Works 01", index=i, title=title, version=1,
             scope=scope, budgetUSD=budget,
             policy=dict(masks=[3, 5, 5], order=list(order), delay=6, window=120, threshold=2))
        for i, (title, scope, budget) in enumerate(GRANTS)
    ]


def motion(packet):
    def valid(value):
        if type(value) is dict:
            return all(type(k) is str and k.isascii() and valid(v) for k, v in value.items())
        if type(value) is list:
            return all(valid(v) for v in value)
        return type(value) is str or (type(value) is int and 0 <= value < 2**53)

    check(valid(packet), "Use text, arrays, objects and safe unsigned integers only")
    raw = json.dumps(packet, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return digest(raw.encode("utf-8"))


def check_vote(envelope, address, rank, panel, packet, action):
    """The signer checks the transaction it will actually sign."""
    fn, rev = action
    check(envelope.network_passphrase == PASSPHRASE and not envelope.signatures,
          "Expected an unsigned Testnet envelope")
    tx = envelope.transaction
    check(tx.source.account_id == address and packet["policy"]["order"][rank] == address,
          "Wrong reviewer")
    check(0 < tx.fee < 100_000_000 and len(tx.operations) == 1, "Unexpected fee or operations")
    op = tx.operations[0]
    check(op.source is None and len(op.auth) == 1, "Unexpected authorization")
    call = op.host_function.invoke_contract
    check(call and Address.from_xdr_sc_address(call.contract_address).address == panel,
          "Wrong panel")
    args = [U32(0), U32(rank), U32(rev)]
    if fn == "approve":
        args.append(motion_bytes(motion(packet)))
    check(call.function_name.sc_symbol.decode() == fn and call.args == args,
          "Call does not match the reviewer's approved action")
    auth = op.auth[0]
    check(auth.credentials.type == xdr.SorobanCredentialsType.SOROBAN_CREDENTIALS_SOURCE_ACCOUNT
          and auth.root_invocation.function.contract_fn == call
          and not auth.root_invocation.sub_invocations, "Unexpected authorization tree")


def reviewer(pipe, rank):
    """Child process. The private key never crosses the pipe."""
    with pipe:
        key = Keypair.random()
        pipe.send(key.public_key)
        config = pipe.recv()
        if config is None:
            return
        panel, order = config
        own_packet = packets(order)[0]
        for action in ROLES[rank]:
            encoded = pipe.recv()
            if encoded is None:
                return
            try:
                env = TransactionEnvelope.from_xdr(encoded, PASSPHRASE)
                check_vote(env, key.public_key, rank, panel, own_packet, action)
                env.sign(key)
                pipe.send(env.to_xdr())
            except (ValueError, RuntimeError, AttributeError):
                pipe.send(None)
                return


class Seat:
    def __init__(self, rank):
        ctx = multiprocessing.get_context("spawn")
        self.pipe, sender = ctx.Pipe()
        self.worker = ctx.Process(target=reviewer, args=(sender, rank), daemon=True)
        self.worker.start()
        sender.close()
        self.pending = None

    def close(self):
        if self.worker.is_alive():
            try:
                self.pipe.send(None)
            except OSError:
                pass
        self.pipe.close()
        self.worker.join(10)
        if self.worker.is_alive():
            self.worker.terminate()
            self.worker.join()

    def receive(self):
        check(self.pipe.poll(120), "Reviewer process did not respond")
        return self.pipe.recv()

    def sign_decorated(self, tx_hash):
        unsigned, self.pending = self.pending, None
        check(unsigned is not None and unsigned.hash() == tx_hash, "Different envelope requested")
        self.pipe.send(unsigned.to_xdr())
        signed = self.receive()
        check(signed, "Reviewer declined the proposed transaction")
        env = TransactionEnvelope.from_xdr(signed, PASSPHRASE)
        check(env.hash() == tx_hash and len(env.signatures) == 1, "Wrong signed response")
        signature = env.signatures[0]
        Keypair.from_public_key(self.public_key).verify(tx_hash, signature.signature)
        return signature


class PacketRun(Run):
    def send(self, tx, signer, evidence):
        if isinstance(signer, Seat):
            # A digest alone is insufficient for a reviewer to inspect an action.
            sim = SimulateTransactionResponse.model_validate(evidence["simulation"])
            signer.pending = self.sdk.prepare_transaction(
                TransactionEnvelope.from_xdr(tx.to_xdr(), PASSPHRASE), sim
            )
        super().send(tx, signer, evidence)


def altered_budget(run, workers, states):
    """One changed dollar. Same panel, grant, registry, revision and relayer."""
    p, current = run.proof, states[0]
    wait_until(current["ready"])
    altered = {**p["packets"][0], "budgetUSD": 12501}
    wrong = motion(altered)
    check(wrong != current["motion"], "Expected a different motion")
    tx = run.builder(run.admin).append_invoke_contract_function_op(
        p["registry"], "record", [U32(0), U32(current["rev"]), motion_bytes(wrong)]
    ).build()
    sim = simulate(tx)
    check(int(sim["latestLedger"]) >= current["ready"], "Review period still open")
    match = re.search(r"Error\(Contract,\s*#(\d+)\)", sim.get("error") or "")
    check(match and int(match[1]) == 10, "Changed budget must fail with BadMotion")
    evidence = capture(tx, sim)
    reads = read_cases(run, workers, "state", int(sim["latestLedger"]))
    evidence["reads"] = reads
    check([case(row) for row in reads] == states, "Unexpected change after refused simulation")
    run.add("steps", dict(
        id="altered-budget", label="The registry refuses the changed $12,501 budget",
        fn="record", i=0, rank=None, rev=current["rev"], motion=wrong, packet=altered,
        source=run.admin.public_key, code=10, error="BadMotion", states=states,
        readLedgers=[int(row["latestLedger"]) for row in reads],
    ), evidence)


def execute(run, stack):
    files = read_wasm(ROOT / "artifacts")
    check({k: digest(data) for k, data in files.items()} == WASM, "Unexpected release Wasm")
    # Replace the default demo signers before funding. Inactive seats keep
    # public keys only. The coordinator never owns an active reviewer's key.
    run.seats = [Keypair.from_public_key(member.public_key) for member in run.seats]
    for rank in ROLES:
        seat = Seat(rank)
        stack.callback(seat.close)
        run.seats[rank] = seat
    for rank in ROLES:
        run.seats[rank].public_key = run.seats[rank].receive()
    p = run.proof
    order = [seat.public_key for seat in run.seats]
    proposals = packets(order)
    policy = proposals[0]["policy"]
    p.update(version=2, grants=[proposal["title"] for proposal in proposals],
             packets=proposals, motions=[motion(packet) for packet in proposals], order=order,
             window=policy["window"], delay=policy["delay"], masks=policy["masks"])
    run.fund()
    deploy(run, "panel", files["panel"], [
        scval.to_vec([scval.to_address(key) for key in order]),
        scval.to_vec([motion_bytes(m) for m in p["motions"]]),
        scval.to_vec([U32(mask) for mask in p["masks"]]),
        U32(p["window"]), U32(p["delay"]),
    ])
    for rank in ROLES:
        run.seats[rank].pipe.send((p["panel"], order))
    deploy(run, "registry", files["registry"], [scval.to_address(p["panel"])])
    with ThreadPoolExecutor(max_workers=3) as workers:
        reads = read_cases(run, workers, "state", p["setup"][-1]["ledger"])
        write(run.evidence / "initial.json", reads)
        states = [case(row) for row in reads]
        for action in (
            ("ari-archive", "Ari approves the proposal", "approve", 0, 0, None),
            ("bea-archive", "Bea adds a second approval", "approve", 0, 1, None),
            ("leave-archive", "Ari recuses from Civic Archive", "leave", 0, 0, None),
            ("accept-archive", "Dee accepts the open seat", "accept", 0, 3, None),
            ("approve-archive", "Dee approves the original proposal", "approve", 0, 3, None),
        ):
            states = step(run, workers, states, action)
        altered_budget(run, workers, states)
        states = step(run, workers, states, (
            "record-archive", "The registry records the $12,500 proposal", "record", 0, None, None,
        ))
        states = step(run, workers, states, (
            "replay", "The registry refuses a duplicate", "record", 0, None, 15,
        ))
        awards = read_cases(run, workers, "award", p["steps"][-1]["ledger"])
    write(run.evidence / "awards.json", awards)
    p.update(final=states, awards=[case(row) for row in awards])
    check(p["awards"] == [states[0], None, None] and states[0]["finalized"],
          "Registry outcomes differ from panel")
    return {"proof": p, "evidence": {
        path.stem: json.loads(path.read_text(encoding="utf-8"))
        for path in sorted(run.evidence.glob("*.json"))
    }}


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--publish-testnet", action="store_true")
    args.add_argument("--output", type=Path, required=True)
    options = args.parse_args()
    if not options.publish_testnet:
        args.error("Use --publish-testnet to deploy a new public Stellar Testnet round")
    dest = options.output
    check(dest.suffix == ".json" and not dest.exists(), "Choose a fresh JSON filename")
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as temp, ExitStack() as stack:
        run = PacketRun(Path(temp))
        stack.callback(run.sdk.close)
        receipt = execute(run, stack)
    with dest.open("x", encoding="utf-8") as out:
        json.dump(receipt, out, indent=2, ensure_ascii=False)
        out.write("\n")
    print("Saved", dest)


if __name__ == "__main__":
    main()
