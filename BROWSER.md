# Run a review on Stellar Testnet

[Run a review](https://prodiggyy.github.io/NextSeat/#live) creates a new panel and sponsor on the public test network. Use a fictional proposal. A sponsor sends one test XLM, never the dollar budget.

1. Choose a panel size, required votes and backups. To protect against a reload, set a new optional password before starting. This encrypts the organizer's temporary keys in this tab only. Closing the tab, losing the password or clearing session storage ends access. Downloads contain public data and the proposal, never signing keys.
2. To sign separately as Bea, open the reviewer page first in a separate tab or device. Paste that temporary public address under **Let Bea sign on a different device**. Leave that device open. After setup, send the downloaded invitation and communicate the sponsor contract address separately. Bea checks both before voting. The second device must stay open.
3. Select **Start on Testnet**. With the default panel, vote yes as Ari and Bea. Have either one step aside. The other vote stays. Accept the seat as Dee. That leaves one approval. Vote yes as Dee, wait six ledgers and record the decision.
4. **Test a $1 increase** uses a fresh simulation. **Send 1 test XLM** signs a real Testnet transaction for the original terms. Try a duplicate. Download the decision and copy the sponsor address for an independent check at [Verify a decision](https://prodiggyy.github.io/NextSeat/#verify).
5. Try a separate round with all three approvals required. Let Bea and Cam step aside and replace both. A single no vote makes approval impossible under this rule. Once the full panel is seated, wait and record the rejection. The sponsor cannot pay.
6. Use **End this session** only after saving the files. The decision and activity files do not let anyone take over a seat. Two minutes of inactivity is not the expiry rule. A pending invitation lasts 120 Stellar ledgers. No available backups means an unfilled seat blocks finalization.

## Reproduce both scenarios

These optional commands publish fresh transactions with disposable accounts using free Testnet tokens. Use new filenames. Each output is a public log with a decision object.

~~~sh
node scripts/prove-review.cjs --publish-testnet approved-run.json
node scripts/prove-review.cjs --publish-testnet rejected-run.json --second
~~~

## Earlier three-grant review

The [Stellar Community Fund’s review panels](https://communityfund.stellar.org/governance) inspired this fictional exercise. We chose the rules for this demo.

Three people review Civic Archive’s request for funding to digitize public records. Two must approve. Ari works for Civic Archive, so Ari steps aside. Watch what happens to the vote when a replacement joins.

[Run a review](https://prodiggyy.github.io/NextSeat/#batch) uses **Stellar Testnet**, a public practice network. Use fictional details only. No wallet is required. No grant money moves.

## Start a new review

1. Keep the example or enter a title, planned work, whole-dollar budget and version.
2. Choose **Play all six roles** to try every step in one tab. For a second signature from another tab, choose **Let Bea vote separately**, then **Open reviewer tab**. Wait for Bea’s public address to appear.
3. Select **Start on Testnet** once. The browser creates temporary accounts, the panel and a separate registry that checks and saves the final decision.

Keep the tabs open. Closing or reloading a tab loses its signing key. Both tabs trust the same website.

## Follow the votes

Use the default replacement rules for this exercise.

1. Select **Approve** as Ari and then as Bea. In two-tab mode, Bea votes in the reviewer tab.
2. As Ari, choose **Step aside** before anyone records the decision. Only Bea’s vote remains.
3. As Dee, choose **Accept seat**. The count stays at one. **Try to record** should fail because the panel still needs a second approval.
4. Choose **Approve** as Dee. Wait six ledgers, or six batches of Stellar transactions, before recording the decision.
5. Select **Test a $1 increase**. A simulation should refuse the change before submission. **Record decision** saves the original terms. **Try recording again** should fail.
6. Choose **Download decision** before closing the tab. **Download activity** saves a separate log of actions in that tab.

To try a different replacement, open [Choose replacements](https://prodiggyy.github.io/NextSeat/#matches) before starting a fresh review. For Civic Archive, allow Eli and Flo only. When Ari leaves, have Eli **Decline**. Flo can now accept. An unanswered offer lasts 120 ledgers. Choose **Close expired offer** to request a new match after the deadline.

## Use a second device

Open the [reviewer page](https://prodiggyy.github.io/NextSeat/#reviewer) first. Copy the new public address starting with G into **Bea’s public address** on the organizer’s device. Start the review there and choose **Download invitation**. On Bea’s device, choose **Open invitation** and select that file.

The invitation contains all three proposals and public accounts. The reviewer page checks them against Testnet. Confirm the registry address separately with the organizer before voting. Never share private keys.

## Verify the exact terms

Get the registry address separately from the decision file. In [Check a grant](https://prodiggyy.github.io/NextSeat/#oldterms), enter that address and select your downloaded decision. The browser checks the terms and votes against Testnet. The file stays on your device.

The site also has two completed examples. In the [Grant review demo](https://prodiggyy.github.io/NextSeat/#archive) (V1), three seats opened and Eli replaced Ari. In [Check a grant](https://prodiggyy.github.io/NextSeat/#oldterms) (V2), only one seat opened. Dee and Bea approved $12,500 to digitize 200 public records and publish an open index. Select **Add $1**, then **Check on Stellar** to see the mismatch.

The [full V2 receipt](examples/packet/receipt.json) includes the signed transactions for that second example. Use the [Python verifier](verify/PACKET.md) to check them independently.

## For developers

With Node 22.12 or newer, these commands run offline from the project root.

~~~sh
node --test scripts/test-browser-testnet.cjs
node scripts/check-ui.cjs
~~~

This optional command **publishes a new round to Stellar Testnet** using the same JavaScript as the browser. Choose a fresh output filename.

~~~sh
node scripts/round.cjs --publish-testnet my-round.json
~~~

If a submission stalls, check the public transaction before trying again. Testnet history and contract storage can expire. Use a fresh round if Testnet has reset.
