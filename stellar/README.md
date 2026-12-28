# Run and verify NextSeat on Stellar Testnet

For a new proposal, start with the [browser workflow](../BROWSER.md).
The [live page](https://prodiggyy.github.io/NextSeat/#live) runs directly
against Testnet. It does not use this Python signing service.

Use the Python tools below to reproduce a saved V2 proposal or the original
V1 walkthrough. Run the commands from the project root with Python 3.11+
in a virtual environment.

## V2 · Check the exact proposal

The [Open Works receipt](../examples/packet/receipt.json) includes the proposal
text, whole-dollar amount, policy, account roster and raw evidence from the
recorded exercise. The standalone verifier uses only the Python SDK and
standard library. Its default mode is offline.

```sh
python -m pip install -r stellar/requirements.txt
python -B verify/test_packet.py -v
python -B verify/packet.py examples/packet/receipt.json --registry CDB5NEW4BH55VFAR5WAYEU2ZR45KYOW74UKAD6BF7PZCX6KISBFJRBY4
```

Add `--online` to the last command to compare all 11 transactions, both
contracts and the live award with Testnet. The expected registry address
comes from a separate trusted source. See the [packet specification and
verification guide](../verify/PACKET.md). The saved record includes two
unsigned simulation refusals. The first adds one dollar to $12,500 after
the six-ledger review period. The second tries to record the original twice.

### Generate a new V2 receipt

**This command publishes to public Stellar Testnet.** Use a new output
filename. It creates fresh accounts, deploys both bundled contracts and runs
the same example with three separate reviewer processes on one machine.

```sh
python -B stellar/packet_run.py --publish-testnet --output .local/new-packet.json
```

Record the `deploy-registry` transaction ID printed during setup. Look up
its created contract on [Stellar Expert Testnet](https://stellar.expert/explorer/testnet)
and use that C-address for `--registry` when verifying your new file. The
registry in the command above for the saved exercise belongs only to that run.
Each new deployment has different reviewer addresses and proposal digests.

The [browser adapter exercise](../scripts/round.cjs) uses the JavaScript
implementation in Node. Its [saved activity log](../examples/adapter.json)
contains the setup, decisions and final readback. A live browser also
offers a small decision JSON file for [checking against the current
registry](https://prodiggyy.github.io/NextSeat/#terms). Only the full
V2 Python receipt contains the historical XDR required by `packet.py`.

## V1 · Original three-award walkthrough

The earlier [run](../site/data/proof.json) binds only the grant title
and records three fictional grant decisions.
One operator controlled the seven disposable accounts. The registry stored each
decision once. No grants were paid and no independent participants were involved.

### Check the existing V1 run

Run these commands from the repository root in a Python 3.11 virtual environment.
The runner used Python 3.11.9, Stellar SDK 15.0.0 and requests 2.34.2.

```sh
python -m pip install -r stellar/requirements.txt
python -B -m unittest stellar.test_preview
python -B verify/check.py --negative-tests
python -B verify/check.py --online
```

The offline verifier checks consistency using saved evidence. The online pass
queries Testnet independently. RPC history is limited, contracts can archive
and Testnet can reset. Historical evidence alone cannot establish inclusion.

### Serve the site and optionally enable the V1 runner

The recorded walkthrough works without the Stellar SDK. From the project root
run these commands, then open [NextSeat](http://127.0.0.1:48768/) in a browser.
The tests use a temporary loopback port and a stub in place of a Testnet worker.

```sh
python -B -m unittest stellar.test_server stellar.test_interactive -v
python -B serve.py
```

By default the Python server serves `site/` and reports its status. The
browser can still deploy V2 contracts directly from [the live page](http://127.0.0.1:48768/#live).
To enable the additional Python runner, stop the local server with Ctrl+C,
install the dependencies above and restart with the explicit Testnet flag.

```sh
python -B serve.py --enable-testnet
```

Start a new fixed run from [the V1 evidence page](http://127.0.0.1:48768/#log).
This publishes Testnet transactions. Keep the server running until the new
round completes. Each run uses fresh accounts and writes
public evidence under `.local/runs/<run-id>/`, leaving the original walkthrough
unchanged. To verify that round, replace `RUN_ID` in the command below with
the directory name.

```sh
python -B verify/check.py --data .local/runs/RUN_ID --online
```

The server binds only to `127.0.0.1`. Use `--port 48769` to select another
port. Load the page using the exact printed address. Only the explicit
`--enable-testnet` mode accepts `POST /api/runs`. It requires the local page's
origin, the `X-NextSeat` token provided by `GET /api/status`, and an empty body.
The worker permits one operation at a time and accepts no user-selected code,
destinations or credentials. Loopback access assumes you trust other processes
on this computer. Do not expose it through a public proxy.

`GET /api/status` tracks five setup and 24 scenario items. The proof for a run
started in this server session is at `/api/runs/<run-id>/proof.json`. The
HTTP response includes the unsigned preview once both contracts exist. The saved
file is unchanged. Each raw record has its own
`/api/runs/<run-id>/evidence/<item-id>.json` URL.

### Direct a V1 round from the local browser

In [the local runner](http://127.0.0.1:48768/#local), one operator plays
every reviewer with disposable accounts. Start the server with
`--enable-testnet`, set eligibility before deployment, then choose the
actions. A fresh deployment creates a new public
Testnet panel and registry. Stop and restart the server to start another room.
Reviewers' keys exist only in process memory. Refreshing the page reconnects
to the same room while the server is running.

Try masks `[6, 3, 5]`. On Civic Archive, Ari can recuse. Eli then has the
first offer. If Eli declines, Flo can accept. A fresh vote from Flo and
another from Bea reach the threshold. Wait for the six-ledger review period
before recording the decision. For a second route, let a Signal Garden
offer expire and ask the relayer to advance it. Offers last 24 ledgers in
this mode. Reaching the deadline enables the timeout operation. A caller
must submit it to advance the contract.

The local HTTP interface uses the same origin and token requirements as the
fixed replay. `POST /api/room` takes a JSON body up to 512 bytes with
`Content-Type: application/json`. It returns HTTP 202 when a command enters
the queue. Poll `GET /api/room` for readiness, the observed ledger, three
panel states, the most recent result and public evidence. Allow deployment to
finish before sending a vote. Use the current revision for each motion.

| Command | Example |
| --- | --- |
| Start | `{"fn":"start","masks":[6,3,5]}` |
| Recuse or decline | `{"fn":"leave","i":0,"rank":0,"rev":0}` |
| Accept | `{"fn":"accept","i":0,"rank":5,"rev":2}` |
| Vote | `{"fn":"approve","i":0,"rank":5,"rev":3}` |
| Advance an expired offer | `{"fn":"timeout","i":1,"rank":null,"rev":1}` |
| Record | `{"fn":"record","i":0,"rank":null,"rev":3}` |

The server simulates each call and signs only after a successful simulation.
Contract refusals return a code with a null transaction ID. A real transaction
can still fail between simulation and ledger close, particularly near expiry.
On a transport or execution error the room stops and preserves completed
evidence. The local server does not authenticate independent human reviewers.

The optional test below **deploys a new public Testnet round** on loopback
port 48769. It exercises the alternate masks, a decline, a blocked early
timeout, approvals, recording and an actual expired offer.

```sh
python -B -m stellar.test_interactive --publish-testnet -v
```

The fixed replay verifier checks a specific 24-step trace. For a custom room,
inspect its own `proof.json`, raw evidence, contract IDs and transaction hashes.

### Reproduce the V1 fixed run from the terminal

This command **publishes transactions to Stellar Testnet**. It generates a
fresh account in memory, asks Friendbot to fund it and creates six reviewer
accounts with valueless test tokens. It never accepts wallet credentials or
stores secret keys. Use a new output directory each time.

```sh
python -B stellar/run.py --publish-testnet --wasm-dir artifacts --output ../nextseat-run-01
python -B verify/check.py --data ../nextseat-run-01 --online
```

To rebuild both modules, follow the [contract instructions](../contracts/README.md)
and pass the release directory to `--wasm-dir`. The verifier checks the
reviewed release hashes. Each run creates new addresses, contract IDs, ledger
numbers and transaction hashes. The role order and motions remain fixed.

The runner prints a JSON line for each item after saving its raw evidence and
updating `proof.json`. An interrupted run leaves a partial record. Once the
process exits, the keys are gone. Start again in a fresh folder.

### Read the V1 evidence

| Evidence | What it demonstrates |
| --- | --- |
| 5 setup transactions | One reviewer funding transaction, two Wasm uploads and two deployments. The separate Friendbot request is outside this count. |
| 17 successful scenario transactions | Votes, recusals, acceptances and three records. Every response includes the signed envelope, transaction ID, result and ledger metadata. |
| 7 rejected simulations | Pending seat, attempted skip, stale revision, displaced offer, missing quorum, early registration and duplicate record. These calls were never signed or submitted. |
| 3 award reads | The registry's final responses match all three sealed cases on the panel. |

Each ID in the [manifest](../site/data/proof.json) maps to
`evidence/<id>.json`. The field `requestXdr` is the original unsigned
transaction before simulation. `simulation` is the RPC response to that request,
absent as a null value for account creation. `receipt` is the full
`getTransaction` result for a signed success and null for a rejected simulation.
For rejections, `ledger` is the simulation's latest ledger. After each scenario
step, `reads` contains three read-only `state` simulations in motion order.
The opening and closing reads are in `initial.json` and `awards.json`.

The offer window is 120 ledgers and the review delay is six ledgers. The live
scenario demonstrates reassignment of pending offers. Declines and timeouts are
covered in the separate [contract tests](../contracts/registry/tests/committee.rs).

### Preview an assignment

`preview.template(proof)` builds an unsigned envelope for the panel's pure
`plan` function. Its three offsets identify big-endian unsigned 32-bit mask
values in the decoded envelope. Use values 0–7 only. An RPC
`simulateTransaction` response returns the base64 SCVal at
`result.results[0].xdr`. A valid three-element response decodes to nine
big-endian unsigned words `[16, 1, 3, 3, a, 3, b, 3, c]`. Each assignment is
0 for Dee, 1 for Eli, 2 for Flo or 3 for no available reviewer. This preview
computes a new plan independent of the recorded votes. It cannot change them.
