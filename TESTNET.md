# Follow the decisions on Stellar Testnet

Start with the [one-dollar experiment](https://prodiggyy.github.io/NextSeat/#terms). The saved evidence contains a full award record plus two refusals. Only a signed, successful transaction counts as a recorded decision. A simulation previews a call and has no transaction hash.

We operated every account in these exercises. They establish software behavior with fictional grants. We did not involve outside reviewers, recruit users or move grant funds.

## V2 · The $12,500 award

[Complete receipt](examples/packet/receipt.json) · [Independent check](verify/PACKET.md) · [Panel](https://stellar.expert/explorer/testnet/contract/CBMPJKCWNZ32OVXE4RRCPETU2R6ADZIXWVAU6I5K3DM5RJG6PF5DENVH) · [Registry](https://stellar.expert/explorer/testnet/contract/CDB5NEW4BH55VFAR5WAYEU2ZR45KYOW74UKAD6BF7PZCX6KISBFJRBY4)

**Open Works 01 · Civic Archive · Proposal version 1.** Digitize 200 public records and publish an open index. The declared budget is USD 12,500.

| Ledger | Action | Result |
|---:|---|---|
| 6,481,542–543 | [Ari](https://stellar.expert/explorer/testnet/tx/ebac65de34687ad3dec3a0b0b46d644df2bbe169f32cd0fc60ff46c68a99ea21) and [Bea](https://stellar.expert/explorer/testnet/tx/e1b2716dc208589aac6b7b12a26cdec083f3f5b7c82006c11fe08d03ac21bcec) approve | Two votes on revision 0 |
| 6,481,544 | [Ari steps aside](https://stellar.expert/explorer/testnet/tx/36fa83f54129f067e1ccf3867d498cbd3e867c81d35468941d0cbd51dea855cd) | Bea’s approval remains. Dee receives the first offer. |
| 6,481,545 | [Dee accepts](https://stellar.expert/explorer/testnet/tx/cf7a1d314cc3fb0ffc9ba594bb71d8d846a2988ff048cdf5a0b2b9c72ffa41a8) | Revision 2, still one approval |
| 6,481,546 | [Dee approves](https://stellar.expert/explorer/testnet/tx/0d3cfa469c03ebbe6f2054a79a1f3b58ea3e15237bc131bf7ad847835ff027e9) | Two votes start a six-ledger review period. |
| 6,481,552 | **Simulation** with USD 12,501 | Error 10, proposal mismatch. The revision and signers are unchanged. |
| 6,481,553 | [Registry records USD 12,500](https://stellar.expert/explorer/testnet/tx/47ddcacbaef3bc76361fb7e2f8dd3c9afd2d4e3a36349825638f4dd9972279c5) | The registry and panel agree on the sealed award. |
| 6,481,553 | **Simulation** of a second registration | Error 15, already recorded |

There are **11 confirmed transactions**. Five create reviewer accounts, upload code and deploy the contracts. Six change the decision. The Friendbot funding request is outside this count. The two refused simulations were never submitted. Signal Garden and Open Atlas had no award at capture.

The V2 digest commits to the terms, version, round, proposal index and policy. The policy includes the reviewer accounts, eligibility masks, threshold, offer window and delay. The registry trusts only the panel fixed at construction. The Python exercise used separate signing processes for Ari, Bea and Dee under the same operator.

### Check the file

Use Python 3.11+ from the repository root. This example supplies the expected registry independently of the receipt file. For a grant you receive, obtain the address from a source you trust.

~~~sh
python -m pip install -r stellar/requirements.txt
python -B verify/packet.py examples/packet/receipt.json --registry CDB5NEW4BH55VFAR5WAYEU2ZR45KYOW74UKAD6BF7PZCX6KISBFJRBY4 --online
python -B verify/test_packet.py -v
~~~

The online verifier matched all 11 transactions and both deployed contracts at Testnet ledger 6,481,556. Omit `--online` to compare signed envelopes, calls, metadata and saved reads locally. An offline pass cannot establish network inclusion. The online check depends on Testnet history and storage retention.

## V2 · Browser and adapter runs

**One tab.** In a fresh run of the redesigned panel, Ari and Bea voted at ledgers 6,482,167 and 6,482,174. At 6,482,175 Ari stepped aside and Bea's vote remained. Dee accepted at 6,482,178 and [voted separately](https://stellar.expert/explorer/testnet/tx/a49a78ef04ee00ad3cd3c13f07994636f1b83de6d77ada5e01628376eaf2cffb) at 6,482,179. After the review period, the browser showed simulation refusal #10 for $12,501. The registry [recorded the original $12,500 decision at 6,482,188](https://stellar.expert/explorer/testnet/tx/985c9f290428a9d8b1ec83fa2d61b3954f27442248120ef7dc0a6910eb48fe75). This was a self-test with disposable accounts.

**Two tabs.** We opened a [fresh browser round](https://prodiggyy.github.io/NextSeat/#live). Bea signed in the reviewer tab at ledger 6,481,718. Ari stepped aside at 6,481,726. Dee accepted at 6,481,730 and approved at 6,481,731. The [browser registry](https://stellar.expert/explorer/testnet/contract/CC3DYIFHY5H4B5QTSPVNQ3TZM3UNJ73K2WAV3F5C255IBYUX2ATR2MWW) [recorded revision 2 at 6,481,739](https://stellar.expert/explorer/testnet/tx/7cd6d5a680f075ee1b7e8509e0510471014cce44f82c3a1a3e9fe265f916bd17). The final transaction is the public check for this separate manual run. [Repeat it in your browser](BROWSER.md).

**The browser adapter in Node.** [Open Library](examples/adapter.json) used the same [JavaScript adapter](site/testnet.js) with a separate reviewer key, version 3, a $4,900 budget and a commitment to index 60 public-domain books. The [script](scripts/round.cjs) exercised 11 signed transactions and three refused simulations. The refusals covered missing quorum, changed terms and a duplicate. The [award was recorded at 6,481,694](https://stellar.expert/explorer/testnet/tx/89c3bdb6b0af4f82cbd78c36e4dcac2eefe7a87ece0901485e0bea79fc96b13a). Its log includes transaction hashes, terms and final state.

A decision saved by the live browser is a smaller `nextseat/decision-2` file. Check it against a separately obtained registry address [in the browser](https://prodiggyy.github.io/NextSeat/#terms). The standalone Python packet verifier expects the full historical Open Works receipt, which includes signed transaction metadata.

## V1 · Three-grant replay and variants

These earlier rounds commit to grant titles only. The [original replay](https://prodiggyy.github.io/NextSeat/#room), [awards](https://prodiggyy.github.io/NextSeat/#registry) and [evidence](https://prodiggyy.github.io/NextSeat/#log) are separate from V2.

| Run | Eligibility masks | Signed successes including setup | Refused simulations | Awards |
|---|---|---:|---:|---:|
| [Original](site/data/proof.json) | 3, 5, 5 | 22 | 7 | 3 |
| [Local repeat](examples/repeat/proof.json) | 3, 5, 5 | 22 | 7 | 3 |
| [Expiry and reassignment](examples/expiry/proof.json) | 6, 3, 5 | 14 | 5 | 1 |
| [Browser with local Python runner](examples/browser/proof.json) | 6, 5, 5 | 12 | 2 | 1 |

Each mask adds 1 for Dee, 2 for Eli and 4 for Flo. With mask 6, [Eli declined](https://stellar.expert/explorer/testnet/tx/9794b51ee9f3670dce2a2110fd1ed11e2b9151817475b7cd2c6538dd9a523658) and [Flo accepted](https://stellar.expert/explorer/testnet/tx/d5fcea541f89cb333be4bd75eb21dd74a85d0701db520afa64bf92d5beec5e9a). Only Bea’s approval remained. [Flo voted](https://stellar.expert/explorer/testnet/tx/baa3868b2737062d0e1052e190ae909a79f6c4b6ef99a7914cfc54c68c727b48) before [revision 3 was recorded](https://stellar.expert/explorer/testnet/tx/541507d41af29284c79a63acde4a9a12940acbd1eaef8bed1c250cdad04888da). A different exercise waited out an offer and submitted an [explicit timeout](https://stellar.expert/explorer/testnet/tx/ccf982cac3519496c105b46a1f338dcb35840abcefc076f1208cc7867a2086c8).

Check the four V1 runs offline with the following commands. Add `--online` to any command to query the public network. The custom exercise checker compares saved receipts and readbacks without replaying every assignment rule.

~~~sh
python -B verify/check.py --negative-tests
python -B verify/check.py --data examples/repeat
python -B verify/exercises.py
~~~

[Reproduction instructions](stellar/README.md) · [Original verifier](verify/README.md) · [Stellar grant review experiments](research/grants.md)
