# NextSeat contracts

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
