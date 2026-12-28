"""One local operator controls the six disposable reviewers in a live round."""

import json
import re
import secrets
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy

WINDOW = 24
DELAY = 6
ERRORS = (
    None, "BadSetup", "BadCase", "Stale", "WrongRank", "NotPending", "Expired",
    "TooEarly", "Pending", "Vacant", "BadMotion", "AlreadyVoted", "NoQuorum",
    "Challenge", "Finalized", "Recorded", "PanelFailure", "Overflow",
)


def parse_request(raw):
    def unique(pairs):
        result = dict(pairs)
        if len(result) != len(pairs):
            raise ValueError("Duplicate field")
        return result

    def uint(v, maximum):
        return type(v) is int and 0 <= v <= maximum

    obj = json.loads(raw.decode("utf-8"), object_pairs_hook=unique)
    if not isinstance(obj, dict):
        raise ValueError("Expected a JSON object")
    fn = obj.get("fn")
    if fn == "start":
        masks = obj.get("masks")
        if (set(obj) != {"fn", "masks"} or not isinstance(masks, list)
                or len(masks) != 3 or not all(uint(v, 7) for v in masks)):
            raise ValueError("Expected three masks between 0 and 7")
    elif fn in ("approve", "leave", "accept", "timeout", "record"):
        if (set(obj) != {"fn", "i", "rank", "rev"} or not uint(obj["i"], 2)
                or not uint(obj["rev"], 0xffffffff)):
            raise ValueError("Expected index, rank and revision")
        if fn in ("record", "timeout"):
            if obj["rank"] is not None:
                raise ValueError("Relayed operations require a null rank")
        elif not uint(obj["rank"], 5):
            raise ValueError("Expected a reviewer rank between 0 and 5")
    else:
        raise ValueError("Unknown operation")
    return obj


class Room:
    """The public snapshot is separate from mutable SDK objects and keys."""

    def __init__(self, jobs, runs, artifacts):
        self.jobs = jobs
        self.runs = runs
        self.artifacts = artifacts
        self.view = dict(phase="idle", ledger=0, proof=None, states=[], last=None)
        self.job = None
        self.checked = 0
        self.polling = False

    def busy(self):
        return self.view["phase"] in ("starting", "working")

    def status(self):
        with self.jobs.lock:
            if (self.view["phase"] == "ready" and not self.polling
                    and time.monotonic() - self.checked >= 2):
                self.polling = True
                threading.Thread(target=self.refresh, daemon=True).start()
            return deepcopy(self.view)

    def refresh(self):
        try:
            from .ledger import rpc
            number = int(rpc("getHealth")["latestLedger"])
            with self.jobs.lock:
                self.view["ledger"] = max(number, self.view["ledger"])
        except Exception:
            # Never extrapolate an unobserved ledger from wall-clock time.
            pass
        finally:
            with self.jobs.lock:
                self.polling = False
                self.checked = time.monotonic()

    def begin(self, command):
        with self.jobs.lock:
            start = command["fn"] == "start"
            required = "idle" if start else "ready"
            if (not self.jobs.enabled or self.jobs.state["phase"] == "working"
                    or self.view["phase"] != required):
                return False
            if start:
                self.key = secrets.token_hex(12)
                self.jobs.launched.add(self.key)
            self.view.update(phase="starting" if start else "working", last=None)
            threading.Thread(target=self.worker, args=(command,), daemon=True).start()
            return True

    def publish(self, phase, ledger, states, last=None):
        from .preview import template
        proof = deepcopy(self.job.proof)
        proof["run"] = self.key
        proof["preview"] = template(proof) if proof.get("registry") else None
        with self.jobs.lock:
            self.view.update(phase=phase, proof=proof, states=states, last=last,
                             ledger=max(ledger, self.view["ledger"]))

    def progress(self, item):
        if not self.job.proof["steps"]:
            self.publish("starting", item["ledger"], [])

    def worker(self, command):
        try:
            with ThreadPoolExecutor(max_workers=3) as pool:
                if command["fn"] == "start":
                    self.setup(command["masks"], pool)
                else:
                    self.act(command, pool)
        except Exception as exc:
            print(f"Room stopped: {type(exc).__name__} {str(exc)[:320]}", file=sys.stderr)
            with self.jobs.lock:
                self.view.update(phase="error", problem=(
                    f"{type(exc).__name__} during the Testnet round. "
                    "Check the server log before restarting for a new round."
                ))

    def setup(self, masks, pool):
        from stellar_sdk import scval
        from .ledger import Run, check, write
        from .run import U32, case, deploy, motion_bytes, read_cases, read_wasm
        files = read_wasm(self.artifacts)
        target = self.runs / self.key
        check(target.resolve() == target, "Refusing a redirected output directory")
        run = self.job = Run(target, window=WINDOW, delay=DELAY, progress=self.progress)
        p = run.proof
        p.update(mode="interactive", masks=masks, awards=[None] * 3)
        run.fund()
        deploy(run, "panel", files["panel"], [
            scval.to_vec([scval.to_address(key) for key in p["order"]]),
            scval.to_vec([motion_bytes(m) for m in p["motions"]]),
            scval.to_vec([U32(mask) for mask in masks]), U32(WINDOW), U32(DELAY),
        ])
        deploy(run, "registry", files["registry"], [scval.to_address(p["panel"])])
        reads = read_cases(run, pool, "state", p["setup"][-1]["ledger"])
        write(run.evidence / "initial.json", reads)
        p["final"] = [case(row) for row in reads]
        run.save()
        self.publish("ready", max(int(row["latestLedger"]) for row in reads), p["final"])

    def act(self, command, pool):
        from .ledger import capture, check, simulate, write
        from .run import U32, case, motion_bytes, read_cases
        run = self.job
        p = run.proof
        fn, i, rank, rev = (command[k] for k in ("fn", "i", "rank", "rev"))
        signer = run.admin if rank is None else run.seats[rank]
        args = [U32(i)]
        if fn == "timeout":
            args.append(U32(p["final"][i]["rank"]))
        elif rank is not None:
            args.append(U32(rank))
        args.append(U32(rev))
        motion = p["motions"][i] if fn in ("approve", "record") else None
        if motion:
            args.append(motion_bytes(motion))
        destination = p["registry" if fn == "record" else "panel"]
        tx = run.builder(signer).append_invoke_contract_function_op(destination, fn, args).build()
        sim = simulate(tx)
        evidence = capture(tx, sim)
        code = None
        if sim.get("error"):
            match = re.search(r"Error\(Contract,\s*#(\d+)\)", sim["error"])
            check(match and 0 < int(match[1]) < len(ERRORS), sim["error"][:300])
            code = int(match[1])
            minimum = int(sim["latestLedger"])
        else:
            run.send(tx, signer, evidence)
            minimum = int(evidence["receipt"]["ledger"])
        reads = read_cases(run, pool, "state", minimum)
        evidence["reads"] = reads
        states = [case(row) for row in reads]
        check([c["motion"] for c in states] == p["motions"], "Motion digest mismatch")
        if fn == "record" and code is None:
            awards = read_cases(run, pool, "award", minimum)
            write(run.evidence / "awards.json", awards)
            p["awards"] = [case(row) for row in awards]
            check(states[i]["finalized"] and p["awards"][i] == states[i], "Missing award")
        p["final"] = states
        who = p["names"][rank] if rank is not None else "Relayer"
        sid = f"action-{len(p['steps']) + 1:04d}-{fn}"
        ledgers = [int(row["latestLedger"]) for row in reads]
        entry = dict(id=sid, label=f"{who} / {fn} / {p['grants'][i]}", fn=fn, i=i,
                     rank=rank, rev=rev, motion=motion, source=signer.public_key,
                     code=code, error=ERRORS[code] if code else None,
                     states=states, readLedgers=ledgers)
        run.add("steps", entry, evidence)
        last = {k: entry[k] for k in ("id", "status", "fn", "i", "rank", "tx", "ledger",
                                      "rev", "code", "error")}
        self.publish("ready", max(ledgers), states, last)
