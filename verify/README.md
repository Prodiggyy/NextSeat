# Check the Testnet decision

For the **V2 single-file receipt** with the grant scope, USD budget and eligibility rules, see [Verify a proposal packet](PACKET.md). The commands below apply to the earlier three-award walkthrough, which binds the grant titles.

Can an approval survive its reviewer's departure? In this walkthrough, Civic Archive starts with two approvals. Ari leaves. The verifier checks the ledger changes that remove Ari's vote, preserve Bea's and prevent the registry from counting the old quorum.

Run these commands from the project root with Python 3.11 or newer. The verifier uses the pinned Python packages in the deployment folder. It never imports the deployment scripts. You need no wallet, signing key or Testnet funds.

```sh
python -m pip install -r stellar/requirements.txt
python verify/check.py --negative-tests
python verify/check.py --online
```

The first check runs offline once the dependencies are installed. It verifies the default `site/data/proof.json` and its adjacent `evidence/` files. Use `--data PATH` for another copy of the same walkthrough. Every run exits nonzero on a mismatch or missing required evidence.

### What a pass means

| Check | Evidence |
|---|---|
| Setup | Testnet network passphrase and signed envelopes for six reviewer accounts, two code uploads and two deployments. Contract IDs derive from the deployer, salt and network. The uploaded bytes match the release hashes in `check.py`. |
| Decision | Decoded calls bind each vote or change to the source account, case, revision and applicable motion. Each motion digest is SHA-256 of the exact UTF-8 grant title. It covers only that title. |
| Storage writes | The check reads before and after states from transaction metadata. It checks the three expected assignment changes, vote removal, acceptances, two-vote threshold, six-ledger delay and final awards. The registry must reference this panel. |
| Rejections | Seven unsigned simulations must report the expected contract errors and have no transaction hashes. Their captured state reads must agree with the surrounding receipts. These simulations cannot prove historical execution on the network. |
| Tampering | `--negative-tests` puts back a departed vote, passes off a simulation as a successful transaction and changes a final seat holder. It tests independent copies in memory and must reject all three. |

Expect 22 signed successful transactions including five setup transactions, zero submitted failures, seven rejected simulations and three awards. The demo uses disposable accounts and no actual grant funds.

### What the network check adds

Offline consistency alone cannot establish ledger inclusion. After the offline checks, `--online` reads the public [Stellar Testnet RPC](https://soroban-testnet.stellar.org). It compares both contract instances, both deployed code hashes and their final write ledgers with the local evidence. It compares each receipt's status, ledger, signed envelope, result and transaction metadata with Testnet. It can fall back to [Testnet Horizon](https://horizon-testnet.stellar.org) for missing historical transactions when full metadata is available.

Two RPC nodes can report different wall-clock execution times for the same transaction. The metadata comparison normalizes only the numeric value of Core's `core_metrics / invoke_time_nsecs` diagnostic. Contract events, storage changes, return values and other metadata must still match.

The verifier never submits or simulates a transaction. It trusts the public services for network history. Receipt retention, expired contract storage, Testnet resets or a later state change can prevent a full online match. A failed online check does not count as a pass. The verifier checks this named walkthrough and these release binaries. It does not establish reviewer independence, authenticate a conflict or certify every possible round.
