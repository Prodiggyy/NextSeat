# NextSeat

**Replace a grant reviewer without restarting the vote.**

[Watch the 95-second walkthrough](https://prodiggyy.github.io/NextSeat/watch.html) · [Inspect the filmed review](demo/README.md)

When a reviewer reports a conflict of interest, NextSeat removes that person's vote and offers the seat to a backup. A separate sponsor contract checks the exact proposal and the panel's final decision before releasing one test token.

[Try the replay](https://prodiggyy.github.io/NextSeat/#room) · [Change the amount by $1](https://prodiggyy.github.io/NextSeat/#terms) · [Run your own review](https://prodiggyy.github.io/NextSeat/#live) · [See the receipt](https://prodiggyy.github.io/NextSeat/#proof)

## Try it in a minute

Civic Archive requests $12,500 to digitize 200 records. Ari and Bea approve. Ari then discloses a job at Civic Archive. When Ari steps aside, Bea's vote stays. Dee accepts the seat and votes independently. After a six-ledger wait, the panel records the decision.

1. Open **Test the $1 change**, choose **Add $1**, then **Check on Stellar**. The sponsor refuses the changed terms in a fresh simulation, even after payment.
2. Reset the original proposal and check again. The sponsor recognizes it and blocks a second payment.
3. Open **Payment receipt** and choose **Verify on Stellar**. Inspect the [actual transfer](https://stellar.expert/explorer/testnet/tx/da4a25bc5cad593888e3cdfeaaef6e21d72d439643f63a0f850658799e2cbc54) or download the decision. The recipient went from 20 to 21 test XLM.

The grant budget is fictional. Only **1 test XLM** moved. The recorded example used accounts we operated. The [Stellar Community Fund](https://communityfund.stellar.org/governance) inspired the example. Its review process and voting rules are distinct from this prototype. We did not run an external pilot.

## How to run

The [live site](https://prodiggyy.github.io/NextSeat/) needs a current browser. No wallet or account is required. For local use with Python 3.11+, run this from the project root.

~~~sh
python -B serve.py
~~~

Open [the local app](http://127.0.0.1:48768/). The default server serves public files. New reviews sign in the browser on Stellar Testnet. Use fictional information. Testnet confirmations need a network connection. The replay and saved receipts remain available if Testnet history expires.

## Verify a custom decision independently

Use Node 22.12+ with the included Stellar SDK. Supply the sponsor contract ID independently from the file. This example checks the published receipt. For another review, substitute the file and address from that review.

~~~sh
node scripts/verify-decision.cjs examples/milestone/decision.json --sponsor CC2SE5RDF35TZGXKGQRVOO65ZMXDPBM6YXAID2WV6A6U64MN5SG6HJD7
~~~

The verifier reads both deployed contracts, checks the release code hashes, reviewers, rules, proposal and final votes, then reports the current payment flag. It trusts Stellar Testnet RPC and the supplied sponsor address. No key or transaction is required. [Browser instructions](BROWSER.md) · [Both Testnet runs](TESTNET.md) · [One-minute pitch](PITCH.md)

## Why use Stellar?

Grant organizers can keep votes manually. A sponsor should also be able to check what those votes cover without access to an organizer's private database. The panel records a fingerprint of the complete terms, reviewers and voting rules. The sponsor reads the bound panel and makes its single transfer in the same transaction that marks the payment complete. The sponsor must authorize it. An organizer cannot change the budget or send a different version through that approval.

[Compare review methods](https://prodiggyy.github.io/NextSeat/#compare) models revised proposals and a two-reviewer stage before a community vote. [Matching across three grants](https://prodiggyy.github.io/NextSeat/#matches) uses the separate earlier planner. It covers all 247 feasible combinations out of 512 when invitations remain movable, matching an independent optimal planner. Choosing the first eligible person covers 168. These are [controlled comparisons](research/comparison.md), not customer outcomes.

[Try a public proposal budget](https://prodiggyy.github.io/NextSeat/#compare). The first [Trustless Work milestone in SCF round 31](https://communityfund.stellar.org/submissions/recNs5mLS2K2GFKVu) supplies a $30,000 example amount. Only the proposal details are historical. We simulate who votes and what would happen if the terms changed.

## Scope and checks

- V3 handles one grant per panel. Choose two or three active reviewers, one to three required approvals within that panel, and up to three eligible backups in priority order. Anyone seated can vote yes, vote no or step aside before the decision is sealed. Conflicts are self-reported. No identity or employment verification is provided.
- The sponsor's single transfer demonstrates a milestone. There is no real disbursement, exchange rate, official Fund integration or binding community ballot. The demo operator controls temporary accounts unless Bea signs separately.
- [Earlier three-grant round](https://prodiggyy.github.io/NextSeat/#batch) retains matching across proposals and the legacy file format. Only the first seat can change there. Its [earlier verifier](verify/PACKET.md) is specific to the V2 fixture.
- [Contract tests](contracts/README.md) · [Reproducible experiments](research/comparison.md) · [Original code license](LICENSE). Third-party SDK and font licenses remain in their own directories.

~~~sh
node --test scripts/test*.cjs research/test-compare.cjs
node scripts/check-ui.cjs
node research/compare.cjs --check
~~~
