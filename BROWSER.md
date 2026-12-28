# Start a real review in two tabs

[Open Live round](https://prodiggyy.github.io/NextSeat/#live) in a current browser. The website is static. Your browser constructs and submits transactions directly to Stellar Testnet. The example projects, accounts and budgets are for demonstration. No grant money moves.

## A two-minute experiment

1. In **Matching lab**, make Dee ineligible and Flo eligible for Civic Archive. Eli and Flo can now take that seat. Choose **Live round**.
2. Enter a public example title, amount, version and deliverable. Keep **Run it myself** selected for a quick solo test. To separate the keys, choose **Give Bea a separate key**, then **Open reviewer tab**. The second tab creates a fresh account and sends its public address to the first. Keep both tabs open.
3. Select **Start on Testnet** once. Friendbot funds the organizer. One transaction creates six reviewer accounts. Two uploads and two deployments pin the panel and its award registry. The organizer cannot sign for Bea in paired mode.
4. Approve as Ari. Approve as Bea in her tab. Check that the ledger shows two votes. Before sealing, recuse Ari. The registry must wait. Let Eli decline. Accept as Flo. The tally stays at one.
5. Try recording with one approval. After the refusal, approve as Flo. Wait until the sixth ledger after quorum. Try adding one dollar before you record the correct amount. The altered proposal fails in simulation. Select **Record award**. A second record cannot replace the first.
6. Save the decision file and get the expected registry address separately from the organizer or the contract link. In **Award registry → Verify exact terms**, enter that address and check the file against the deployed contracts.

The current example uses three seats, two required approvals, six named reviewer roles, three grant motions and at most one replacement per grant at any instant. A reviewer can leave the replaceable seat again. Alternate offers expire after 120 ledgers. Timeout is permissionless and requires an explicit call. Calendar duration depends on ledger timing.

## Separate devices

Open the [reviewer page](https://prodiggyy.github.io/NextSeat/#reviewer) on a second device first. Copy only its new public G-address to the organizer’s setup form. After deployment, choose **Save public invitation** on the organizer device. Open that JSON file in the reviewer page. The reviewer checks the published release hashes, both contract addresses, rules, roster, all three motions and the assigned account against the live ledger. Check the registry against your independently agreed address before approving. No existing account, seed phrase, extension or private-key input is needed.

A second tab is a way to exercise separate signing contexts. Same-origin tabs still trust the same website software. Two tabs run by the same operator do not demonstrate independent human review. The public invitation contains all three proposals and the public roster, so only use non-sensitive examples. Testnet activity is public. The ephemeral signers remain in memory and are discarded on page reload. No recovery service is provided. For a new panel, reload the page after saving public evidence.

## Verify the exact terms

The vote commits to the SHA-256 digest of the canonical JSON proposal. It includes schema, round, index, title, version, deliverable, integer dollar amount and the policy. The policy carries the ordered public keys, eligibility masks, six-ledger delay, 120-ledger offer window and threshold of two. The v2 browser recomputes these digests and checks that the roster and rules match the deployed panel. The contracts treat each digest as opaque. They enforce exact matching and role permissions. They do not judge proposal content, discover conflicts, prove legal identity or escrow the amount.

A downloaded browser decision contains the proposal bundle and sealed case. The site looks up the live panel and registry, checks the pinned release hashes, then compares the registry value field by field. The downloadable public [Open Works evidence](examples/packet/receipt.json) is a different format for a fixed historical exercise. Its [standalone verifier](verify/PACKET.md) checks the signed XDR, deployment, operations and recorded transitions offline, and checks live inclusion with the online option.

## Reproduce the browser adapter exercise

With Node 22.12 or newer, the following tests use the vendored Stellar SDK. The first two commands are offline. The third publishes a fresh Testnet round with a separate reviewer key and writes public evidence to a new file. Do not reuse an existing filename.

~~~sh
node --test scripts/test-browser-testnet.cjs
node scripts/check-ui.cjs
node scripts/round.cjs --publish-testnet my-round.json
~~~

No Mainnet endpoint is configured. If Testnet has reset, redeploy from Live round. If an action is interrupted, refresh the state and check the public record before repeating it. If a tab closes before the vote, its temporary signing key cannot be recovered. Use a new round. The Testnet contracts have normal storage retention limits.
