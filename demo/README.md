# The $1 grant test

[Watch the narrated walkthrough](https://prodiggyy.github.io/NextSeat/watch.html) · [Open the MP4](NextSeat.mp4) · [Timed captions](NextSeat.srt) · [Try the $1 change](https://prodiggyy.github.io/NextSeat/#terms)

The video uses captures from the working browser app. We edited the scrolling, zooms and pointer movements for clarity, shortened network waits and added synthetic narration and English captions. The opening and closing budget editor uses the public replay. The review in between uses a fresh panel on Stellar Testnet.

| Time | What to look for |
| --- | --- |
| 00:00 | Change the proposed budget from $12,500 to $12,501. |
| 00:06 | Open a new three-person review. Require two approvals. |
| 00:24 | Ari and Bea vote yes. Ari reports a conflict and steps aside. |
| 00:39 | Dee accepts the seat. Only Bea’s vote counts until Dee votes. |
| 00:52 | Record the decision after the conflict window closes. |
| 01:03 | Simulate a $1 increase. The sponsor refuses the changed terms. |
| 01:12 | Send 1 test XLM on the original terms. Simulate a duplicate and inspect the receipt. |
| 01:28 | Reproduce the experiment in the public budget editor. |

## Check the run in the film

We operated the temporary accounts for this fictional exercise. Civic Archive, the two-vote rule and the events are examples inspired by the Stellar Community Fund. No grant dollars moved.

[All 12 transactions and both simulations](../examples/film/activity.json) · [Decision](../examples/film/decision.json) · [Panel](https://stellar.expert/explorer/testnet/contract/CAPVERYEG3DEZKXALG7QN626H47FHQIZ3AEUZTKNNDXUKXBF7DN7W445) · [Sponsor](https://stellar.expert/explorer/testnet/contract/CDXJGHSMEITX4WL5ZUV6XB3CJOYOIFNZE7I2OE26LPLEPH4MMC5BD7CQ)

1. At [ledger 6,494,160](https://stellar.expert/explorer/testnet/tx/fc9bf563bd7e31e5aa3d55e6b596074a4844f9f0758e38059ebbc2fd70fe52d1), Ari stepped aside. [Dee joined](https://stellar.expert/explorer/testnet/tx/b049ef2c746ff81813bf733ff874ef24599e043ecc7094e23840b1b9101f9dfc) and [voted separately](https://stellar.expert/explorer/testnet/tx/21e557920f876e4b4209cc3e52ad9618622d1aa73d155c428e5d3b28ef14e696).
2. [The panel approved the proposal](https://stellar.expert/explorer/testnet/tx/c2f5e690546688811e4bfbebf6717f915c24ab0df5210e5dbbe9428053437810). The extra dollar failed in simulation with code 10.
3. [The sponsor transferred 1 test XLM](https://stellar.expert/explorer/testnet/tx/35727e8a755cb8ef1254494749e3701a0b69498d7d239fb4f90d016c15e6977b). A duplicate failed in simulation with code 15. Neither simulation sent a transaction.

Run the following from the repository root with Node 22.12+ to check the filmed decision. Testnet records can expire.

~~~sh
node scripts/verify-decision.cjs examples/film/decision.json --sponsor CDXJGHSMEITX4WL5ZUV6XB3CJOYOIFNZE7I2OE26LPLEPH4MMC5BD7CQ
~~~

The earlier [story renderer](render.py) produces a separate silent illustration named `Story.mp4`. To repeat the narrated demonstration with your own panel, follow the [browser instructions](../BROWSER.md).
