# NextSeat

**Replace a grant reviewer without restarting the vote.**

A grant committee decides which projects should get funding. If a reviewer reports a conflict of interest, NextSeat removes that reviewer’s vote on the affected grant, keeps the other votes and invites a replacement. Applicants can check who approved their grant and what the reviewers agreed to on Stellar.

[**Grant review demo**](https://prodiggyy.github.io/NextSeat/#room) · [Run a review](https://prodiggyy.github.io/NextSeat/#live) · [Check a grant](https://prodiggyy.github.io/NextSeat/#terms) · [One-minute walkthrough](PITCH.md)

## Try the demo

The [Stellar Community Fund’s review panels](https://communityfund.stellar.org/governance) inspired this fictional example. We designed the voting and replacement rules for NextSeat.

Civic Archive wants to digitize public records. Our example panel needs two approvals from three reviewers. Ari and Bea say yes. Then Ari discloses a conflict. **Ari works for Civic Archive**, the group asking for funding.

Select **Remove Ari’s vote**. Bea’s approval stays. Ari’s vote on a different proposal still counts. The replacement gets a seat and must decide how to vote.

The demo replays a completed review on **Stellar Testnet**, a public practice network. **No grant money moves.** You can try it without a wallet or account.

## Why are there two different replacements?

We ran two separate reviews of Civic Archive.

- **Eli in the [Grant review demo](https://prodiggyy.github.io/NextSeat/#room) (V1).** Three seats opened. Eli took Civic Archive so Dee and Flo could cover the others. Follow the votes in [Grant decisions](https://prodiggyy.github.io/NextSeat/#registry) and the [Activity log](https://prodiggyy.github.io/NextSeat/#log). V1 identified proposals by title.
- **Dee in [Check a grant](https://prodiggyy.github.io/NextSeat/#terms) (V2).** Only one seat opened, and Dee was first in line. Dee and Bea approved **$12,500 to digitize 200 public records and publish an open index**. Select **Add $1**, then **Check on Stellar**. The amount no longer matches. V2 also checks the work promised, proposal version and voting rules.

[Choose replacements](https://prodiggyy.github.io/NextSeat/#matches) lets you change who can serve. Each backup can take one seat. Of [512 possible combinations](research/results.json), 247 let us fill all three seats. NextSeat found all 247. Taking the first eligible person for each grant filled all seats in 168.

## Run your own review

Open [Run a review](https://prodiggyy.github.io/NextSeat/#live). Play all six roles or let Bea vote in a second tab. Starting a review creates temporary accounts and publishes Testnet transactions. Use fictional details. Save your decision before closing the tab.

[Browser instructions](BROWSER.md) · [Testnet results](TESTNET.md) · [50-second animation of the earlier V1 review](demo/NextSeat.mp4)

## Why use Stellar?

A sponsor can check a committee’s decision without needing access to its internal records. Two programs on Stellar, called Soroban contracts, work together. The first manages the panel and its votes. The second, the award registry, asks the panel to confirm the exact proposal and the votes that still count. It records each decision once. The applicant can check the same public record.

We ran the examples ourselves. No outside reviewers or sponsors took part. The software records that a reviewer stepped aside. It cannot discover a conflict or verify someone’s employment.

## Verify the V2 decision

The [full receipt](examples/packet/receipt.json) includes 11 signed transactions and two refused simulations. The [standalone verifier](verify/PACKET.md) checks the proposal, eligible reviewers, signatures, contract code and [recorded decision](https://stellar.expert/explorer/testnet/tx/47ddcacbaef3bc76361fb7e2f8dd3c9afd2d4e3a36349825638f4dd9972279c5). Supply the registry address independently of the file.

From the project root with Python 3.11+, run

~~~sh
python -m pip install -r stellar/requirements.txt
python -B verify/packet.py examples/packet/receipt.json --registry CDB5NEW4BH55VFAR5WAYEU2ZR45KYOW74UKAD6BF7PZCX6KISBFJRBY4 --online
~~~

Omit `--online` to check the saved evidence offline. Only the online check can confirm inclusion on Testnet. Network history may expire.

### Run locally

Start `python -B serve.py` and open [127.0.0.1:48768](http://127.0.0.1:48768/). Live reviews still use public Testnet. For offline tests, use the installed Python dependencies and Node 22.12+.

~~~sh
python -B verify/test_packet.py -v
python -B research/verify.py
node --test scripts/test-browser-testnet.cjs
node scripts/check-ui.cjs
~~~

[Contract tests](contracts/README.md) · [Python runners](stellar/README.md) · [Source](https://github.com/Prodiggyy/NextSeat)
