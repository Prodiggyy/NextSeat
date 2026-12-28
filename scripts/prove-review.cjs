"use strict";
// Fresh disposable accounts. No signing key is written to disk or printed.
const assert = require("node:assert/strict"),
  fs = require("node:fs");
if (process.argv[2] !== "--publish-testnet" || !process.argv[3])
  throw Error("Specify --publish-testnet OUTPUT.json");
const { S, api, net } = require("./review-cli.cjs");
const output = process.argv[3],
  alt = process.argv.includes("--second");
if (fs.existsSync(output)) throw Error("Choose a new filename.");
async function balance(id) {
  const key = S.xdr.LedgerKey.account(
    new S.xdr.LedgerKeyAccount({
      accountId: S.Keypair.fromPublicKey(id).xdrPublicKey(),
    }),
  ).toXDR("base64");
  const r = await net.rpc("getLedgerEntries", { keys: [key] });
  return Number(
    S.xdr.LedgerEntryData.fromXDR(r.entries[0].xdr, "base64").value.balance,
  );
}
async function run() {
  const guest = S.Keypair.random();
  const session = await api.start(
    alt
      ? {
          ...api.defaultForm,
          title: "Canopy",
          budgetUSD: 2400,
          version: 2,
          scope: "Map 12 shade sites.",
          size: 3,
          threshold: 3,
        }
      : api.defaultForm,
    console.log,
    guest.publicKey(),
  );
  const { bundle, events } = session,
    pin = bundle.sponsor;
  console.log(bundle.panel, pin);
  const other = { bundle, events, signers: [null, guest] };
  const act = async (fn, rank = -1, code = 0) => {
    const who = rank === 1 ? other : session;
    who.state = session.state;
    const x = await api.act(who, fn, rank);
    console.log(x.label, rank, x.ledger, x.tx || "simulation #" + x.code);
    assert.equal(x.code, code);
    session.state = who.state;
    return session.state;
  };
  const simulate = async (extra, code) => {
    const form = {
      ...bundle.packet.form,
      budgetUSD: bundle.packet.form.budgetUSD + extra,
    };
    const result = await api.simulate(bundle, form, pin);
    console.log("Simulate", form.budgetUSD, result);
    assert.equal(result.code, code);
    events.push({ label: "simulate", budgetUSD: form.budgetUSD, ...result });
  };
  const before = await balance(bundle.packet.recipient);
  await simulate(0, 12);
  await act("approve", 0);
  assert.equal((await act("approve", 1)).votes, 3);
  if (!alt) {
    assert.equal((await act("leave", 0)).votes, 2);
    assert.equal((await act("accept", 3)).votes, 2);
    await act("seal", -1, 12);
    assert.equal((await act("approve", 3)).votes, 10);
  } else {
    assert.equal((await act("leave", 1)).votes, 1);
    await act("leave", 2);
    assert.equal(session.state.pending, 24);
    await act("accept", 3);
    await act("accept", 4);
    await act("reject", 4);
  }
  assert.ok(session.state.ready);
  while (session.state.ledger < session.state.ready) {
    await new Promise((r) => setTimeout(r, 2500));
    session.state = await api.inspect(bundle, pin);
  }
  assert.equal((await act("seal")).result, alt ? 2 : 1);
  const decision = api.receipt(session);
  await api.verify(decision, pin);
  const fake = structuredClone(decision);
  fake.bundle.packet.form.budgetUSD++;
  await assert.rejects(api.verify(fake, pin));
  await simulate(1, 10);
  assert.equal(await balance(bundle.packet.recipient), before);
  if (!alt) {
    await act("release");
    assert.equal(session.state.paid, true);
    await simulate(0, 15);
    await simulate(1, 10);
  } else await simulate(0, 12);
  const after = await balance(bundle.packet.recipient);
  assert.equal(after - before, alt ? 0 : 10000000);
  const data = {
    decision,
    events,
    before,
    after,
    ledger: session.state.ledger,
  };
  fs.writeFileSync(output, JSON.stringify(data, null, 2) + "\n", {
    flag: "wx",
  });
  console.log(
    "Confirmed",
    events.filter((x) => x.tx).length,
    "transactions. Recipient stroops",
    before,
    after,
  );
}
run().catch((e) => {
  console.error(e.message, e.cause?.code, e.stack?.split("\n").slice(1, 5));
  process.exitCode = 1;
});
