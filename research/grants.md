# Which approvals survive a change of reviewer?

The Stellar Community Fund (SCF) [Build Award handbook](https://stellar.gitbook.io/scf-handbook/scf-awards/build-award)
describes a review process in which teams submit a budget and milestones,
receive panel feedback and may make revisions. On the [Open Track](https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/open-track),
two delegates review each submission before eligible proposals reach a
community vote. The [quarterly governance process](https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/quarterly-governance-process)
asks delegates to give early notice if they can no longer fulfill their duties.

We used that context to design two experiments. **Can a sponsor verify
who approved the exact budget? Can a reviewer leave one proposal without
losing a vote on another?** Both experiments used fictional grants and
accounts we controlled on Stellar Testnet. SCF did not run or endorse
these tests. We have no evidence that its reviewers faced either incident.

## Test 1 · Change the amount by one dollar

In **Open Works 01**, Civic Archive asked for $12,500 to digitize 200
public records and publish an open index. We gave each grant three seats,
required two approvals and allowed one seat to change hands.

| What we did | What happened |
| --- | --- |
| Ari and Bea approved version 1. | Civic Archive had two approvals. |
| [Ari stepped aside](https://stellar.expert/explorer/testnet/tx/36fa83f54129f067e1ccf3867d498cbd3e867c81d35468941d0cbd51dea855cd). | Bea’s approval remained. Dee received an offer. |
| [Dee accepted](https://stellar.expert/explorer/testnet/tx/cf7a1d314cc3fb0ffc9ba594bb71d8d846a2988ff048cdf5a0b2b9c72ffa41a8). | The seat was full. The tally stayed at one. |
| [Dee voted](https://stellar.expert/explorer/testnet/tx/0d3cfa469c03ebbe6f2054a79a1f3b58ea3e15237bc131bf7ad847835ff027e9). | Two approvals started a six-ledger wait. |
| After the wait, we tested $12,501 with the same reviewers and seat revision. | The simulation rejected the changed proposal. No transaction was submitted. |
| We submitted the original $12,500. | The [registry recorded the decision](https://stellar.expert/explorer/testnet/tx/47ddcacbaef3bc76361fb7e2f8dd3c9afd2d4e3a36349825638f4dd9972279c5) at ledger 6,481,553. |

The second contract checks the panel and a fingerprint of the proposal
that includes the version, budget, deliverable and review rules. A second
attempt to record the same decision failed in simulation. No grant money
moved. The [saved receipt](../examples/packet/receipt.json) contains 11
confirmed transactions and both simulations. The [V2 verifier](../verify/PACKET.md)
explains how to check the signatures and compare the record with Testnet.

## Test 2 · Leave one grant and keep another vote

In a [separate, earlier replay](../site/data/proof.json), Ari had approved
both Civic Archive and Signal Garden. At ledger 6,462,170, [Ari stepped
aside from Civic Archive](https://stellar.expert/explorer/testnet/tx/2c74c42b8ca3f93686e3a7970f114b4d005febea0dfd6c11cd4ff9dc79b10cc2).
Its tally dropped from two to one. Signal Garden kept Ari’s approval.
Simulations rejected an attempt to record the grant during the vacancy
and a ballot using an outdated seat revision. Neither went to a ledger.

This V1 replay identifies proposals by title only. Three vacancies led to
different replacement offers than in Test 1. The local research script
compares the saved fields. The [V1 verifier](../verify/README.md) checks
transaction evidence separately.

## Supplementary research from another grant committee

### One reviewer, eleven decisions, one recusal

The [Zcash Community Grants minutes for July 6, 2026](https://forum.zcashcommunity.com/t/zcash-community-grants-zcg-meeting-minutes-7-6-2026/56577)
give us an unusually clear test. We chose this meeting because it names
one reviewer who recused from both discussion and voting on a specific
grant. We coded every proposal in the opening post.

| Item in agenda order | The reviewer's position | Committee outcome |
| --- | --- | --- |
| 2 · [Zcash Türkiye](https://forum.zcashcommunity.com/t/zcash-turkiye-2026-q3-4-2027-q1-2-3-4/56274) | Supported | Approved asynchronously |
| 7 · [Zaino](https://forum.zcashcommunity.com/t/grant-application-zaino-stability-performance-testing/56367) | Stepped aside | Approved |
| 8 · [Rozo](https://forum.zcashcommunity.com/t/rozo-merchant-pos-fast-zcash-payments-for-merchants-irl-grant-application/56374) | Opposed | Declined |

The full agenda contains **16 items**. Four were approved, seven declined
and five remained open. Of the 11 decided items, the minutes attribute
remarks to this reviewer on 10 and record the recusal on the other one.
Remarks alone cannot establish how someone voted. Three items were marked
asynchronous, so agenda order cannot establish when votes were cast.

### Did the recusal prevent approval?

No. Zaino requested $50,000. Three other members explicitly supported it.
That meets the [published approval threshold](https://zcashcommunitygrants.org/selection/)
of three out of five. The minutes also mention asynchronous voting. We
leave the exact ballot total unknown and make no claim about disbursement.

Holding that threshold fixed, five members can form ten distinct
three-person approving groups. Excluding one member leaves four possible
groups. The six others all contain the recused reviewer. This counts
possible combinations, without assigning probabilities. The minutes give
no basis to say a replacement was needed, an earlier vote was revoked or a
wrong decision occurred.

### Can a normal database enforce the rule?

Yes. We treated five explicit individual positions and the recusal as six
permission checks. The question is whether the reviewer could participate,
regardless of how they felt about the proposal. These are tests of the
policies below. We did not test ZCG's own software.

| Policy | Wrongly allowed | Wrongly blocked |
| --- | ---: | ---: |
| One role enabled for the meeting | 1 | 0 |
| One role disabled for the meeting | 0 | 5 |
| Per-proposal SQLite allow list | 0 | 0 |

The [script](grants.py) runs the third policy against an in-memory database
with foreign keys enforced. It supplies the recusal explicitly. This
checks enforcement, leaving discovery of undisclosed conflicts unresolved.
Existing platforms also support this workflow. [Zealous](https://zealous.co/help/taking-submissions/setup-judging/handling-judge-conflicts-of-interest/)
explains how organizers remove a judge from selected entries and replace
them when coverage falls short.

For a program that trusts a single operator, that can be sufficient.
NextSeat targets a narrower case where another organization wants its
**own award registry** to check the current panel and proposal before
recording a decision. We have no sponsor pilot or evidence of willingness
to adopt that arrangement.

ZCG uses different voting rules. No participant in that meeting took
part in either NextSeat experiment.

### Reproduce and challenge the coding

Run these commands in this folder with Python 3.10+ and SQLite support.
No network access is needed.

```sh
python -B grants.py --json
python -B test_grants.py -v
python -B verify.py
```

The [agenda](grant_minutes.csv) is a manual extract. Topic links identify
proposals. The [meeting minutes](https://forum.zcashcommunity.com/t/zcash-community-grants-zcg-meeting-minutes-7-6-2026/56577)
are the source for all positions and outcomes. Count proposals once in
the summary, then use the detailed discussion to code the speakers.

- Initials A, G, H, P and Z follow the member names. We treated the
  spelling variant of Z on item 2 as the same person and counted H's two
  remarks on item 11 once. Silence stays unclassified.
- H explicitly supported item 2 and opposed 1, 4, 8 and 10. Items 3, 5,
  6, 9 and 12 contain commentary or collective wording. Those five and the
  five open items are excluded from the six permission checks.
- [Six deliberately selected records](grant_controls.json) test the
  definition of a current vote recusal on a grant. The [2021 postponement](https://forum.zcashcommunity.com/t/zomg-meeting-minutes-2-23-3-9-2021/38867),
  [2023 approval](https://forum.zcashcommunity.com/t/zcash-community-grants-meeting-minutes-8-21-23/45505)
  and Zaino qualify. A [role appointment](https://forum.zcashcommunity.com/t/zcash-community-grants-meeting-minutes-3-18-2024/47191),
  [discussion-only evidence](https://forum.zcashcommunity.com/t/zcash-community-grants-meeting-minutes-8-31-2026/57394)
  and [future recusal](https://forum.zcashcommunity.com/t/zcash-community-grants-meeting-minutes-12-21-2026/60412)
  do not. This sample cannot estimate how often recusals happen.

Offline tests reproduce [the reported numbers](grant_results.json) from
the coding and check for contradictions. They cannot authenticate the
transcription. Each source link is provided for that independent check.
