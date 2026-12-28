# One reviewer, eleven decisions, one recusal

**What should a grant system do when a committee member is eligible to
review some proposals and must step away from another?**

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

## Did the recusal prevent approval?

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

## Can a normal database enforce the rule?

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

## What the Stellar demonstration adds

In a [separate fictional Testnet replay](../site/data/proof.json), one
reviewer had already approved two proposals. At ledger 6,462,170 a
[successful recusal](https://stellar.expert/explorer/testnet/tx/2c74c42b8ca3f93686e3a7970f114b4d005febea0dfd6c11cd4ff9dc79b10cc2)
removed one approval from Civic Archive, taking it from two to one. Signal
Garden kept its approval. A registry attempt during the vacancy and an old
revision ballot were refused in simulations. Neither refusal was submitted.

This example uses two of three votes and a replacement offer. ZCG uses
different rules. No Zcash participant used NextSeat in this test. The local
research check compares recorded fields. The [transaction verifier](../verify/README.md)
performs the separate chain evidence checks.

## Reproduce and challenge the coding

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
