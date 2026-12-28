# What happens when a reviewer leaves?

**One reviewer, eleven decisions, one recusal.** The [July 6 Zcash Community
Grants minutes](https://forum.zcashcommunity.com/t/zcash-community-grants-zcg-meeting-minutes-7-6-2026/56577)
attribute remarks to the same reviewer on ten decided items. On Zaino, the
reviewer stepped away from discussion and voting. The committee approved
the grant. Our [case study](grants.md) examines all 16 agenda items, compares
three permission policies and tests the corresponding rule in a separate
fictional Testnet round.

An earlier [Zcash Foundation vacancy](https://zfnd.org/moving-forward-addressing-the-zomgs-seat-vacancy/)
involved a different problem. A committee member resigned. The sixth-ranked
candidate declined and the seventh accepted.

NextSeat targets public grant panels where an independent sponsor needs
to verify who could approve a decision. The [Stellar Community Fund](https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/quarterly-governance-process)
has its own selection and confirmation rules. We have no evidence that it
would adopt NextSeat. **These records establish the problem. Product-market
fit remains untested.** No users were recruited and no sponsor ran a pilot.

## Can three alternates cover three vacancies?

If proposal 1 can use A or B and proposals 2 and 3 can each use A or C,
assigning A first leaves only C for two jobs. Assigning **B, A, C** covers
all three. This pattern appears in two sets of historical conference bids
under the positive-or-tentative assumption. The grant scenario is fictional.

Each cell counts groups where all three seats could be filled. Each
alternate can serve once and all vacancies are open at the same time.
The exact method maximizes coverage, then breaks ties in proposal and
reviewer order. Accepted assignments stay fixed in the live contract.

| Scenarios | First available | Fewest options first | Exact |
| --- | ---: | ---: | ---: |
| All 512 eligibility maps | 168 | 232 | 247 |
| Positive bid only | 1,177 | 1,450 | 1,482 |
| Positive or tentative | 5,094 | 6,733 | 7,024 |
| Any nonmissing bid | 143,841 | 149,502 | 149,591 |

The last three rows reuse the same 150,000 hypothetical groups, 50,000 per
[PrefLib conference file](https://preflib.github.io/PrefLib-Jekyll/dataset/00039).
Each sample draws three distinct reviewers and three distinct papers.
Samples can repeat. Broad eligibility includes nonresponses and is optimistic.
The exact method improves on the stronger heuristic by 291 groups under
positive or tentative bids, or 0.194 percentage points. A centralized solver
can match this coverage. The separate question for Stellar is whether an
award registry will reject a stale decision.

## Reproduce offline

Run `python3 verify.py` here with Python 3.10+ and its standard library.
It checks the [grant analysis](grant_results.json), regenerates
[512 cases](cases.json), verifies coverage with a second
matcher, compares [results](results.json) and, when available, checks the
contract fixture. It recalculates totals from [saved histograms](benchmark.json).
To regenerate the samples from local copies of the three linked source
files, use Python 3.11 and `python3 benchmark.py --raw-dir PATH`. The script
checks each file's SHA-256. Raw bids are excluded from this package.

[Numeric archive inputs](archive.json) also reproduce 43 ranked positions
and 30 announced seats across the [2024 correction](https://mailarchive.ietf.org/arch/msg/ietf-announce/GfCeGkAv3VEymrzBf-PasOB0WzU/),
[2025 decline](https://datatracker.ietf.org/nomcom/ann/1874742/) and
[2026 affiliation cap](https://datatracker.ietf.org/nomcom/ann/2704326/)
with [later confirmation](https://datatracker.ietf.org/nomcom/ann/2705334/).
The replay uses recorded groupings, declines and [historical RFC 3797](https://www.rfc-editor.org/rfc/rfc3797.html).
NextSeat starts from a supplied roster and runs no lottery.
