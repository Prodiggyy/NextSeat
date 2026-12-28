# Run a grant review in your browser

Three people review Civic Archive’s request to digitize public records. Two must approve. Imagine Ari works for Civic Archive and has to step aside. Can a replacement approve the project?

[Run a review](https://prodiggyy.github.io/NextSeat/#live) uses **Stellar Testnet**, a public practice network. Use fictional details only. No wallet is required. No grant money moves.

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

Get the registry address separately from the decision file. In [Check a grant](https://prodiggyy.github.io/NextSeat/#terms), enter that address and select your downloaded decision. The browser checks the terms and votes against Testnet. The file stays on your device.

The site also offers a [full V2 receipt](examples/packet/receipt.json) for a separate, completed example. Use its [Python verifier](verify/PACKET.md) to check signed transactions. The [Grant review demo](https://prodiggyy.github.io/NextSeat/#room) is an earlier V1 replay in which Eli replaces Ari after three seats open.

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
