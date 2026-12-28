# How many reviews need to be repeated?

On [Stellar Testnet](../TESTNET.md), Ari and Bea approved Civic Archive.
Ari stepped aside. Bea’s approval stood, so only [Dee had to approve](https://stellar.expert/explorer/testnet/tx/0d3cfa469c03ebbe6f2054a79a1f3b58ea3e15237bc131bf7ad847835ff027e9).
If the applicant had changed the budget, neither approval would have covered the new amount.

## What happened in the two saved runs?

The script counts confirmed approval calls after the first departure on the
affected proposals. It excludes setup, simulations, replacements accepting
seats and final registration. Everyone in these trials was played by our team.

| Evidence | Grants affected | Approvals kept | New approvals observed | If each affected grant had restarted |
| --- | ---: | ---: | ---: | ---: |
| [V1 with three openings](../site/data/proof.json) | 3 | 1 | 5 | 6 |
| [V2 with one opening](../examples/packet/receipt.json) | 1 | 1 | 1 | 2 |

The last column is hypothetical. Both panels needed two approvals per grant.
We counted approval calls, without estimating review time, administrative work
or cost. The [receipt verifier](../verify/PACKET.md) checks the underlying V2 evidence.

## What if a proposal changes before a community vote?

The [Stellar Community Fund Open Track](https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/open-track)
uses two reviewers. Applicants may revise their proposal after feedback.
Eligible proposals then go to a community vote. The
[Build Award handbook](https://stellar.gitbook.io/scf-handbook/scf-awards/build-award)
describes the revision window. [SCF governance](https://communityfund.stellar.org/governance)
explains voting and delegation.

We borrowed that sequence for four fictional exercises. **We chose** to
require two positive reviews of the current version before a simulated handoff.
We also chose the rules for reviewer departure, capacity and reapproval.
These assumptions describe our experiment. SCF did not participate or endorse
it. We have no evidence that SCF restarts reviews or experiences these incidents.

| Simulated change | Restart affected proposals | Keep valid reviews in ordinary records | NextSeat model | Ready for community vote |
| --- | ---: | ---: | ---: | ---: |
| A reviewer leaves after both approve | 2 | 1 | 1 | 1 of 1 |
| The applicant adds $1 | 2 | 2 | 2 | 1 of 1 |
| One departure, one revision, one unchanged | 4 | 3 | 3 | 3 of 3 |
| Two vacancies, one eligible backup | 2 | 1 | 1 | 1 of 2 |

Columns two through four count the **additional approvals** needed for the
proposals that can proceed. A proposal missing a reviewer stays blocked
under all three policies and contributes zero to everyone's workload count.
We assume all the necessary new reviewers approve. A handoff means that a
panel finished its review. We stop there, before any community ballots,
selection or payment.

Two custom panels illustrate the limits. With a three-person panel and no
prior votes, everyone needs two new approvals. With five reviewers and a
three-vote threshold, two proposals each losing one of three approvals need
two new approvals between them, or six under a restart. The five-person
committee, version changes and community handoff are offline simulations.
A revised proposal starts a fresh review. The model never edits an existing
on-chain proposal in place.

The conventional policy checks the reviewer and proposal version against a
list of valid reviews. The NextSeat model clears the departing seat’s vote
and keeps other current votes. All policies share the same assignments.
**A well-designed conventional system ties NextSeat.** A reason to use Stellar
is that a separate sponsor can check the decision without access to the
committee’s internal records.

## Does the order of replacement offers matter?

Three vacant positions and three backups give nine yes-or-no eligibility
choices. We tested every one of the 512 possible tables. Only 247 have a
complete assignment when each backup can take one seat. These tables have
equal weight in our experiment. Their real-world frequencies are unknown.

| Policy or offer timing | Complete assignments out of 247 possible |
| --- | ---: |
| First eligible backup in proposal order | 168 |
| Fewest eligible backups first, ties in proposal order | 232 |
| Conventional maximum matching | 247 |
| NextSeat with all offers still open | 247 |
| NextSeat if the first offer is accepted before both later openings | 196 |
| NextSeat if each offer is accepted before the next opening | 168 |

For example, Civic Archive can take Dee or Eli. Signal Garden and Open Atlas
can each take Dee or Flo. If Dee already accepted Civic Archive, only Flo
remains for the two other grants. With all offers open, the panel can invite
Eli to Civic Archive and leave Dee and Flo available. The protocol respects
accepted seats. It cannot guarantee the best eventual assignment before
future vacancies are known.

## Reproduce or change the experiment

Use Node 22.12+ from the project root. These commands run locally without
dependencies or network requests.

~~~sh
node research/compare.cjs
node research/compare.cjs --check
node --test research/test-compare.cjs
node research/compare.cjs --custom research/committees.json
~~~

Edit a copy of [the scenario list](committees.json) to try your own rules.
Choose the committee, threshold, previous signers, one optional departure
per proposal and eligible backups from Dee, Eli and Flo. Each scenario
allows one to three proposals. Set `revise` to true to start version 2.
Set `ballot` to true to label completed reviews for the simulated vote.
Run `--custom` with your file to see who kept a vote and who replaced whom.

[The script](compare.cjs) calls the [browser assignment code](../site/logic.js)
and checks each result against a separate matching algorithm. The
[tests](test-compare.cjs) also challenge the handoff with duplicate, stale and
departed reviews. To regenerate [the browser figures](../site/comparison.js)
from the checked-in scenarios, run `node research/compare.cjs --write`.
