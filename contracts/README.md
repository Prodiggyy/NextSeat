# NextSeat contracts

## V3 · Review one grant and release a test payment

The [review contract](review/src/lib.rs) handles one proposal. A separate
[sponsor contract](sponsor/src/lib.rs) checks the final decision before it
can send a fixed amount of a configured token. The NextSeat demonstration
uses valueless XLM on Stellar Testnet. These contracts are separate from
the earlier three-grant examples below.

1. Set the six addresses and the exact proposal digest. Choose two or
   three starting reviewers and an approval threshold between one and the
   panel size. Set the eligible replacements, waiting period and time to
   accept an offer. Both times use Stellar ledgers.
2. Each active reviewer can approve, reject or step aside. Leaving clears
   that reviewer's vote and resets the wait. Offers follow the supplied
   order. A replacement must accept before voting. Other votes remain.
3. A full panel can approve once it reaches the threshold. It can reject
   once even unanimous support from the remaining undecided reviewers
   would fall short. Either outcome must wait before anyone can call
   `seal`. A sealed decision is final.
4. The sponsor signs `release` and the nested token transfer. The sponsor
   contract reads its own configured review contract. The approved digest
   must match and the grant must still be unpaid. A successful transfer
   marks that grant paid. A failed transfer leaves it unpaid.

The sponsor retains the balance until release. The review contract
compares proposal digests and does not interpret currency amounts.
Check the sponsor, recipient, token, amount in token base units and
grant terms together before signing. A confirmed vote alone cannot move
funds or guarantee that the sponsor has sufficient funds.

### Reading V3 state

`state()` returns the [review record](v3.rs) stored under `review`.
Ranks 0 and 1 always start on the panel. Rank 2 starts only on a
three-person panel. Backups are ranks 3, 4 and 5. In the eligibility
mask, the values 1, 2 and 4 select those three backups respectively.
In `active`, `pending`, `excluded`, `votes` and `no`, the bit value for
rank *r* is instead 2 raised to *r*. No account can cast both ballots.

Each successful departure, decline, acceptance or timeout advances
`rev` once. A vote leaves the revision unchanged. All pending offers
share one deadline. A new offer joining that group inherits the existing
deadline. Anyone may call `timeout` from that ledger onward. Expired
offers also retire during a later departure. An empty seat with no
eligible backup blocks finalization. A replacement may leave again.

`ready` is the earliest ledger for sealing, or zero while no outcome is
ready to start its wait. If enough votes survive a departure the wait
starts again when the panel fills. `result` stays 0 until sealing, then
becomes 1 for approval or 2 for rejection. Repeating a seal with the
same motion and revision returns the original decision.

`grant()` returns the [sponsor record](sponsor/src/lib.rs) under `grant`.
The sponsor constructor fixes the review contract, sponsor, token,
recipient, amount and motion. `release` checks the motion before the paid
flag. Error 10 means a different motion, 15 means a repeat payment,
12 means a missing decision or approval and 13 means the panel's wait
has yet to expire.

### Reproduce the V3 tests

Run these commands from this directory with the toolchain listed below.
The first test pass uses the Rust contracts. The second runs the same
[tests](sponsor/tests/review.rs) against compiled Wasm. Both use a local
Soroban host with simulated authorization and a Stellar asset contract.

| [V3 release files](../artifacts/) | Bytes | SHA-256 |
| --- | ---: | --- |
| `nextseat_review.wasm` | 10,745 | `626e36d2f7e5bd77c62c65ed0551de8c187eb9400e39406ec903e02ee176c80c` |
| `nextseat_sponsor.wasm` | 10,973 | `44c9aa78e0682d589f34b77cc8b2f4af4f69be40114b87a39fc3e6c500c48024` |

```sh
cargo test --locked -p nextseat-sponsor --test review
cargo build --locked --release --target wasm32v1-none -p nextseat-review -p nextseat-sponsor
NEXTSEAT_WASM_DIR="$PWD/target/wasm32v1-none/release" cargo test --locked -p nextseat-sponsor --test review
```

To test the bundled Wasms on PowerShell, use

```powershell
$env:NEXTSEAT_WASM_DIR = (Resolve-Path ../artifacts).Path
cargo test --locked -p nextseat-sponsor --test review
```

## V1 and V2 · Three grants and a decision registry

The [panel](panel/src/lib.rs) manages three grant decisions. The
[registry](registry/src/lib.rs) records each final decision once by calling
the panel fixed at deployment. An award is a decision receipt. No funds move.

## Run the checks

From this directory, use Rust 1.89.0, the `wasm32v1-none` target, and Python
3.10+ for the optional fixture check. Cargo pins Soroban SDK 23.5.3.

```sh
python3 registry/tests/check_plans.py
cargo test --workspace --locked
cargo build --workspace --locked --release --target wasm32v1-none
NEXTSEAT_WASM_DIR="$PWD/../artifacts" cargo test --locked --test committee
```

In PowerShell, use `python` and replace the last command with these two lines.

```powershell
$env:NEXTSEAT_WASM_DIR = (Resolve-Path ../artifacts).Path
cargo test --locked --test committee
```

Add `--offline` to Cargo commands when dependencies are cached. Leave
`NEXTSEAT_WASM_DIR` unset for native tests. Point it at
`target/wasm32v1-none/release` to test a local rebuild instead.

Eight [tests](registry/tests/committee.rs) passed natively and again with
both release Wasms loaded in the local Soroban host. All 512 planning
previews matched the frozen inputs. Separate scenarios exercise real
cross-contract calls, failed calls with unchanged state, wrong signers,
retired offers, expiry boundaries, recusal after voting, and duplicate
recording. The local host simulates ledgers and authorizations.

| [Release files](../artifacts/) | Bytes | SHA-256 |
| --- | ---: | --- |
| `nextseat_panel.wasm` | 18,998 | `13eda1ac18f41b0c1fbf43d66be62543634f8252f684063541f2a111dab56a7f` |
| `nextseat_registry.wasm` | 6,339 | `6c0b4a2a8eff0f07ee747ad4070631b191404143c8a72259e5f98ade336f9112` |

## Decision rules

- The constructor fixes the six reviewers, three motion digests, eligibility
  masks, priority order, offer window and challenge delay. Organizers supply
  these inputs. The contracts cannot verify real-world conflicts of interest.
- Seats 1 and 2 are permanent. Seat 0 starts at rank 0 on each motion. Its
  departure clears that vote and resets the challenge for that motion alone.
- Each alternate can hold one offer or seat. Masks use bits 1, 2, 4 for
  A, B, C. The planner maximizes filled open seats, breaking ties by motion
  order then A, B, C, vacancy. Accepted seats stay locked. This can leave
  fewer matches than a plan that could move seated reviewers.
- `plan` uses 0–3 for A through vacancy. `state` uses roster ranks 3–5
  for A–C and 6 for a vacancy. A seat change or new offer advances `rev`.
  An unchanged offer keeps its original deadline. Declines, resignations
  and timeouts exclude that alternate from that motion. Any caller can
  advance an unanswered offer from its deadline. Rematching retires all
  elapsed offers together.
- Two active votes out of three start the delay only when seat 0 is filled.
  After a replacement accepts, two remaining votes can start a fresh delay
  without requiring a third vote. The delay allows a recusal before sealing.
  There is no adjudication service. Anyone may seal the current revision
  once eligible. Its frozen receipt stays readable by the registry.

See [shared.rs](shared.rs) for the case fields and stable error codes.
