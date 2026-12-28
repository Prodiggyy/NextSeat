# Who reviewed which version of a grant?

The Stellar Community Fund (SCF) [Open Track](https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/open-track)
assigns two reviewers from the quarter’s delegate panel to a submission.
Teams can revise their proposals after feedback. Eligible submissions then
go to a community vote. SCF also [asks delegates](https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/quarterly-governance-process)
to confirm participation after selection and flag changes in availability early.

That sequence raises a practical question for a grant sponsor. **If a
reviewer steps aside or the budget changes, which approvals still count?**
The handbook describes the workflow. We have no evidence of a voting
error at SCF or of demand from SCF for NextSeat.

## What we tested on Stellar

In our fictional **Open Works 01** round, Civic Archive requested $12,500
to digitize 200 records and publish an open index. Ari and Bea approved.
When Ari stepped aside, only Bea’s approval remained. Dee took the seat
and cast a new vote. The registry refused $12,501 in a simulation and
[recorded $12,500 on Testnet](https://stellar.expert/explorer/testnet/tx/47ddcacbaef3bc76361fb7e2f8dd3c9afd2d4e3a36349825638f4dd9972279c5).

We chose three seats, two required approvals and a six-ledger wait for
this experiment. SCF runs its own review and voting process. We controlled
every account, moved no grant funds and ran no outside pilot.

[Follow the two Testnet experiments](grants.md) · [Check the V2 receipt](../verify/PACKET.md)

## Can three replacements cover three grants?

In the [original three-grant replay](../site/data/proof.json), Civic Archive
can use Dee or Eli. Signal Garden and Open Atlas can each use Dee or Flo.
If Dee takes Civic Archive first, only Flo remains for two grants. With all
three offers still open, assigning **Eli, Dee and Flo** in grant order covers
all three. The panel can change a pending offer. It leaves accepted seats in place.

We checked all 512 ways to mark three replacements eligible or ineligible
for three grants. Each person could fill one vacancy. Taking the first
available person filled all three seats in **168** cases. Starting with the
grant that had the fewest choices raised that to **232**. Checking every
assignment found all **247** cases with a full solution. Ties follow grant
order, then reviewer priority.

A centralized solver can achieve the same result. Stellar lets a separate
registry check the current panel and the exact proposal before it records
a decision. These counts measure coverage. User demand remains untested.

## Supplementary research from other programs

### Grant committees

The [July 6 Zcash Community Grants minutes](https://forum.zcashcommunity.com/t/zcash-community-grants-zcg-meeting-minutes-7-6-2026/56577)
attribute remarks to one reviewer on ten decided items. That reviewer
stepped aside on Zaino. Our [historical case study](grants.md#supplementary-research-from-another-grant-committee)
examines all 16 agenda items and compares three permission policies.

An earlier [Zcash Foundation vacancy](https://zfnd.org/moving-forward-addressing-the-zomgs-seat-vacancy/)
involved a resignation. The sixth-ranked candidate declined and the
seventh accepted. These records describe other committees’ decisions.

### Conference reviewer assignments

We tested the three matching methods on hypothetical groups drawn from
conference bids. Each cell counts groups where all three seats could be
filled. Two files contain the eligibility pattern from the fictional
grant example when tentative bids count as positive.

| Eligibility assumption | First available | Fewest options first | Exact |
| --- | ---: | ---: | ---: |
| Positive bid only | 1,177 | 1,450 | 1,482 |
| Positive or tentative | 5,094 | 6,733 | 7,024 |
| Any nonmissing bid | 143,841 | 149,502 | 149,591 |

The three rows reuse the same 150,000 hypothetical groups, 50,000 per
[PrefLib conference file](https://preflib.github.io/PrefLib-Jekyll/dataset/00039).
Each sample draws three distinct reviewers and three distinct papers.
Samples can repeat. Broad eligibility includes nonresponses and is optimistic.
The exact method improves on the stronger heuristic by 291 groups under
positive or tentative bids, or 0.194 percentage points.

### Historical selection records

[Numeric archive inputs](archive.json) reproduce 43 ranked positions
and 30 announced seats across the [2024 correction](https://mailarchive.ietf.org/arch/msg/ietf-announce/GfCeGkAv3VEymrzBf-PasOB0WzU/),
[2025 decline](https://datatracker.ietf.org/nomcom/ann/1874742/) and
[2026 affiliation cap](https://datatracker.ietf.org/nomcom/ann/2704326/)
with [later confirmation](https://datatracker.ietf.org/nomcom/ann/2705334/).
The replay uses recorded groupings, declines and [historical RFC 3797](https://www.rfc-editor.org/rfc/rfc3797.html).
NextSeat starts from a supplied roster and runs no lottery.

## Reproduce offline

Run `python3 verify.py` here with Python 3.10+ and its standard library.
It checks the [grant analysis](grant_results.json), regenerates
[512 cases](cases.json), verifies coverage with a second
matcher, compares [results](results.json) and, when available, checks the
contract fixture. It recalculates totals from [saved histograms](benchmark.json).
To regenerate the samples from local copies of the three linked source
files, use Python 3.11 and `python3 benchmark.py --raw-dir PATH`. The script
checks each file's SHA-256. Raw bids are excluded from this package.
