# Verify a NextSeat V2 receipt

Was the proposal recorded for $12,500 or $12,501? The [example receipt](../examples/packet/receipt.json) contains the full proposal, the panel rules, the signed Stellar Testnet transactions and captured simulation results. [packet.py](packet.py) checks those records without relying on the app, the deployer or any local files besides the receipt.

## Run the check

Use Python 3.11 or newer. You can copy just `packet.py` and `receipt.json` into an empty directory. Install the Stellar Python SDK once.

```sh
python -m pip install stellar-sdk==15.0.0
```

**Get the expected registry address separately.** For a real decision, obtain it from the fund's published rules or another source you already trust. Copying it from the JSON would let the file choose its own registry. The following example uses the registry for the included Open Works 01 round.

```sh
python packet.py receipt.json --registry CDB5NEW4BH55VFAR5WAYEU2ZR45KYOW74UKAD6BF7PZCX6KISBFJRBY4
python packet.py receipt.json --registry CDB5NEW4BH55VFAR5WAYEU2ZR45KYOW74UKAD6BF7PZCX6KISBFJRBY4 --online
```

From the project root, use these paths instead.

```sh
python verify/packet.py examples/packet/receipt.json --registry CDB5NEW4BH55VFAR5WAYEU2ZR45KYOW74UKAD6BF7PZCX6KISBFJRBY4 --online
python verify/test_packet.py -v
```

The default check is offline. The online check runs it first. Either command returns a nonzero exit code for an incomplete check or a mismatch. The verifier never submits transactions or asks for a signing key.

## What to look for

| Item | Expected result for the included receipt |
|---|---|
| Proposal | Open Works 01, Civic Archive, index 0, version 1 |
| Scope | Digitize 200 public records and publish an open index. |
| Declared budget | USD 12,500. This award records a decision and transfers no grant funds. |
| Eligibility | Dee and Eli can replace Ari on this proposal. One vacancy gives priority to Dee. |
| Outcome | Ari's vote was removed. Dee accepted and voted. Bea's approval remained. The panel finalized revision 2 with two votes. |
| Timing | A review window of six ledgers elapsed. The award became eligible at ledger 6,481,552 and was [recorded at 6,481,553](https://stellar.expert/explorer/testnet/tx/47ddcacbaef3bc76361fb7e2f8dd3c9afd2d4e3a36349825638f4dd9972279c5). |
| Other proposals | Signal Garden and Open Atlas had no award at capture. |
| Two simulations | An extra dollar changed the digest and produced error 10. A second registration produced error 15. Neither is a submitted transaction. |

### How the checks work

The verifier encodes each proposal as UTF-8 JSON with sorted keys, no insignificant whitespace and no ASCII escaping of Unicode. Integers have exact types. It checks the SHA-256 digest of the complete packet, including scope, version, declared whole-dollar budget and policy, against the panel constructor and the signed calls. Only the digest is passed to the voting and recording functions. The contract treats it as an opaque identifier.

The panel's on-chain configuration specifies the reviewer order, motion digests, eligibility masks and deadlines. Bits 0, 1 and 2 in each mask correspond to ranks 3, 4 and 5. Masks 3, 5 and 5 therefore allow Dee or Eli for Civic Archive and Dee or Flo for each remaining proposal. The threshold of two is a rule of the pinned contract release. The verifier checks the corresponding policy value and independently reconstructs the votes and deadlines.

The offline check derives both contract IDs, checks code hashes, verifies source signatures on all eleven transaction envelopes and compares the expected state changes with the saved transaction metadata. It also compares saved reads, the registry return value and the final award. Rejection checks compare the unsigned requests, captured errors and surrounding states. Offline consistency cannot establish network inclusion.

The online check queries the public [Stellar Testnet RPC](https://soroban-testnet.stellar.org). It reads the two deployed instances and code entries and compares all eleven transaction records. The comparison ignores only the node-specific execution time in the `core_metrics / invoke_time_nsecs` diagnostic. It checks the live case and award for index 0, allowing the other two proposals to progress after capture. The seven seat and relayer addresses, contract keys and transaction hashes are public. No proposal text is sent by the verifier.

### Limits

This verifier implements the specific Open Works 01 V2 example and the two pinned contract releases. It is not a general grant verifier. It relies on the public RPC for network history. RPC retention limits, Testnet resets or expired storage can prevent later online confirmation. The historical simulations cannot be independently confirmed as transactions. The six reviewer names are demo labels. Separate signing accounts do not establish independent human reviewers, a genuine conflict, delivery of the work or funding availability.
