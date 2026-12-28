# NextSeat

**The panel approved $12,500. What happens if the award adds one dollar?**

That extra dollar is an easy way to test a harder question. After a reviewer steps away, can an applicant still prove who approved the terms that reached the sponsor?

[Try the one-dollar test](https://prodiggyy.github.io/NextSeat/#terms) · [Run a review](https://prodiggyy.github.io/NextSeat/#live) · [Inspect the code](https://github.com/Prodiggyy/NextSeat)

## One minute at the judges’ table

**0–20 seconds · Change the amount.** Open [Civic Archive](https://prodiggyy.github.io/NextSeat/#terms). Add $1 to the declared budget. The copy in your browser no longer matches the recorded decision. Restore the amount and change the deliverable instead. The mismatch follows the edit.

**20–40 seconds · Check who voted.** Restore the original terms and read the live registry. Ari’s approval disappeared when Ari stepped aside. Dee accepted the vacant seat, then voted separately. Bea’s approval survived. The panel sealed revision 2 with **Dee and Bea**.

**40–60 seconds · Follow the transaction.** After the six-ledger wait, we tried $12,501 under the same revision. Testnet simulation returned proposal mismatch, error 10. The unchanged decision [succeeded at the next ledger](https://stellar.expert/explorer/testnet/tx/47ddcacbaef3bc76361fb7e2f8dd3c9afd2d4e3a36349825638f4dd9972279c5). A duplicate attempt returned error 15 in simulation. [One JSON file](examples/packet/receipt.json) contains the 11 signed transactions and both simulation results. The [standalone verifier](verify/PACKET.md) checks the file against a registry address you supply separately.

## What Stellar enforces

The panel controls who may vote. Each approval names the proposal digest and current revision. Leaving clears that seat’s approval only for the affected grant. The panel considers all pending vacancies together so the same alternate cannot take two seats.

The sponsor’s registry fixes its panel at deployment. A relayer asks it to record a decision. The registry calls the panel to seal the exact motion, checks the result and stores the award once. A copied tally alone cannot authorize that write.

## The customer we built for

An open-source fund runs a public review committee. A separate sponsor recognizes the awards. The applicant wants a receipt that both parties can check without asking for access to the committee’s internal system.

The [July 6 grant minutes](https://forum.zcashcommunity.com/t/zcash-community-grants-zcg-meeting-minutes-7-6-2026/56577) document one reviewer stepping aside on a specific proposal while participating elsewhere. A per-proposal database solved [all six permission checks](research/grants.md) in our study. The reason to use Stellar here is the sponsor’s ability to enforce a decision directly across that organizational boundary.

## Give it a harder test

- **Try two signing contexts.** In a [fresh Testnet round](https://prodiggyy.github.io/NextSeat/#live), put Bea’s key in a second tab. Approve, recuse, replace and try recording with one vote. [Our own two-tab run](TESTNET.md) recorded a separate award at ledger 6,481,739.
- **Open three seats.** The [original V1 replay](https://prodiggyy.github.io/NextSeat/#room) shows why the first offer can strand another grant. [Change eligibility](https://prodiggyy.github.io/NextSeat/#matches) and see whether all three seats can still be filled. The [50-second animation](demo/NextSeat.mp4) covers this earlier title-only round. The current app looks different.

All demos use fictional proposals and Testnet accounts controlled by our team. No grant funds moved. We have no external pilot or evidence of adoption. The system enforces disclosed eligibility and voting rules. It cannot detect a hidden conflict.
