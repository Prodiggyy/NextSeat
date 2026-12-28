# NextSeat

**A reviewer can give up a seat. They can’t give away their vote.**

NextSeat lets a public grant panel change reviewers without losing track of who approved what. On Stellar, one Soroban contract manages the panel. A second contract records the award only after checking the proposal, the current panel revision and the votes that still count.

[**Try changing one dollar**](https://prodiggyy.github.io/NextSeat/#terms) · [Start a live Testnet round](https://prodiggyy.github.io/NextSeat/#live) · [Judge walkthrough](PITCH.md) · [Source](https://github.com/Prodiggyy/NextSeat)

## The $12,501 test

Civic Archive asked for **$12,500 to digitize 200 public records and publish an open index**. Ari and Bea approved. Ari then stepped aside. Dee accepted the vacant seat with only Bea’s vote on the board. Dee had to vote separately.

After the review period, we added one dollar and kept the reviewers, revision and relayer the same. The registry’s Testnet simulation refused $12,501. The original decision [went on record at ledger 6,481,553](https://stellar.expert/explorer/testnet/tx/47ddcacbaef3bc76361fb7e2f8dd3c9afd2d4e3a36349825638f4dd9972279c5). A simulated second registration failed too.

[Edit the budget or deliverable](https://prodiggyy.github.io/NextSeat/#terms) and compare it with the award. Edits stay in your browser. You can read the live registry or [download the complete V2 receipt](examples/packet/receipt.json). This round contains **11 confirmed transactions and two unsigned simulations**. The award records a decision. No grant funds moved.

## Run the panel yourself

1. Open a [new round](https://prodiggyy.github.io/NextSeat/#live) and enter a public example proposal. Use one tab or give Bea a separate signing key in a [reviewer tab](https://prodiggyy.github.io/NextSeat/#reviewer).
2. Deploy to **public Stellar Testnet**. The browser creates disposable accounts and two contracts. No wallet extension, existing account or local signing server is required.
3. Approve as Ari and Bea. Have Ari leave before sealing. Accept as the first eligible alternate. Try recording with one approval, then cast a fresh vote and wait six ledgers.
4. Record the award and save the decision file. Supply the registry address you trust separately when [checking the file](https://prodiggyy.github.io/NextSeat/#terms).

Keep the tabs open until you save the result. Temporary keys disappear on reload. The invitation and decision files contain proposal details. Use non-sensitive examples. [Two-tab and separate-device instructions](BROWSER.md) · [Testnet run log](TESTNET.md)

## Why a separate registry?

The [July 6 Zcash Community Grants minutes](https://forum.zcashcommunity.com/t/zcash-community-grants-zcg-meeting-minutes-7-6-2026/56577) show why permission belongs to each proposal. One reviewer commented on ten decided items and recused from discussion and voting on Zaino. Other reviewers approved it. [Our public-data study](research/grants.md) found that a per-proposal SQLite allow list passed all six permission checks.

NextSeat is for the case where a sponsor wants its **own registry** to enforce the panel’s decision. The registry calls the panel fixed at deployment, checks the exact motion and revision, and stores the sealed result once. Anyone can relay the decision. The applicant can inspect which account held each seat and which approvals counted.

The V2 proposal digest covers the round, proposal index, title, version, deliverable, declared whole-dollar budget and policy. That policy includes the ordered accounts, eligibility, deadlines and voting threshold. The contracts compare digests. People still decide which rules to publish and when to disclose a conflict.

## Verify it independently

Python 3.11+ and the Stellar SDK are enough for the [standalone V2 check](verify/PACKET.md). Obtain the registry ID independently of the receipt. The command below uses the Open Works 01 registry. Run from the repository root.

~~~sh
python -m pip install -r stellar/requirements.txt
python -B verify/packet.py examples/packet/receipt.json --registry CDB5NEW4BH55VFAR5WAYEU2ZR45KYOW74UKAD6BF7PZCX6KISBFJRBY4 --online
~~~

Omit `--online` for a local consistency check. The online check compares signed transactions, deployed code, panel and registry with Testnet. The browser’s smaller decision download has a [separate verification path](BROWSER.md#verify-the-exact-terms).

### Offline checks

After installing the Python dependencies, use Node 22.12+ for the browser tests. The Stellar JavaScript SDK is bundled.

~~~sh
python -B verify/test_packet.py -v
python -B research/verify.py
node --test scripts/test-browser-testnet.cjs
node scripts/check-ui.cjs
~~~

[Contract tests and release hashes](contracts/README.md) · [Python runners](stellar/README.md) · [All recorded exercises](TESTNET.md)

## Explore the original round

The [V1 replay](https://prodiggyy.github.io/NextSeat/#room) focuses on three competing vacancies. Its motions bind grant titles only. When more seats open, a pending offer can move. An accepted seat stays assigned. The panel tries up to 64 assignments, maximizing filled seats and breaking ties by proposal order and reviewer priority.

In the [matching lab](https://prodiggyy.github.io/NextSeat/#matches), change who can serve. Of [512 possible eligibility grids](research/results.json), 247 admit a complete assignment. NextSeat fills all seats in all 247. Choosing the first eligible reviewer in proposal order fills all seats in 168. Starting with the fewest options fills all seats in 232.

[Original awards](https://prodiggyy.github.io/NextSeat/#registry) · [V1 evidence](https://prodiggyy.github.io/NextSeat/#log) · [50-second motion explainer](demo/NextSeat.mp4). The film illustrates the original V1 round. The current interface has changed.

## Run locally

~~~sh
python -B serve.py
~~~

Open [127.0.0.1:48768](http://127.0.0.1:48768/). The static site lives in [site/](site/). Browser Testnet actions communicate directly with Stellar even when the optional Python signing service is disabled. [Legacy local controls](stellar/README.md) are separate.

## Boundaries

We ran every exercise ourselves with fictional grants and disposable accounts. Separate signing contexts demonstrate account separation. We have no outside users, sponsor pilot or endorsement. The MVP supports three grants, three seats each, one replaceable seat per grant and three shared alternates. It cannot discover undisclosed conflicts, verify human identities, compel acceptance or assess delivery. Testnet storage and transaction history may expire. This release has no Mainnet workflow.
