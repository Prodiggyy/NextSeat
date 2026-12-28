// node scripts/test-browser-testnet.cjs
// Offline. All RPC responses are reconstructed from the shipped ledger data.
"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

globalThis.fetch = async () => assert.fail("Unexpected network access");
const asset = (name) => fs.readFileSync(path.resolve(__dirname, "..", name));
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const json = (name) => JSON.parse(asset(name));
function embedded(name, variable) {
  const source = asset("site/data/" + name + ".js").toString().trim();
  const prefix = "window." + variable + "=";
  assert(source.startsWith(prefix));
  return JSON.parse(source.slice(prefix.length).replace(/;$/, ""));
}

// The same browser distribution used on the site. No npm install.
assert.equal(hash(asset("site/vendor/stellar-sdk.min.js")),
  "22e181ee26d454b446b6ce1906842d007d59a3747d9e6a87109c45749eb367d7");
const S = require("../site/vendor/stellar-sdk.min.js");
const createTestnet = require("../site/testnet.js");
const packet = json("examples/packet/receipt.json");
const { proof, evidence } = packet;
const { panel, registry, packets } = proof;
const bundle = { panel, registry, packets };
const release = {
  panel: "13eda1ac18f41b0c1fbf43d66be62543634f8252f684063541f2a111dab56a7f",
  registry: "6c0b4a2a8eff0f07ee747ad4070631b191404143c8a72259e5f98ade336f9112",
};
const engine = createTestnet(S, release);
const meta = (r) => S.xdr.TransactionMeta.fromXDR(r.resultMetaXdr, "base64").value;

// Construct getLedgerEntries results from the actual operation changes, never
// from the interpreted proof.final, proof.awards or proof.motions fields.
function instances(receipt, type = "ledgerEntryUpdated") {
  const rows = meta(receipt).operations[0].changes
    .filter(c => c.type === type && c.value.data.type === "contractData")
    .map(({ value: { data } }) => {
      const id = S.Address.fromScAddress(data.value.contract).toString();
      const key = new S.Contract(id).getFootprint().toXDR("base64");
      return { key, xdr: data.toXDR("base64") };
    });
  assert.equal(rows.length, 2);
  return { latestLedger: receipt.ledger, entries: rows };
}
const record = evidence["record-archive"].receipt;
const after = instances(record);
const before = instances(record, "ledgerEntryState");
const ok = result => ({ ok: true, status: 200, json: async () => ({ result }) });
function fixture(snapshot = after, other = () => assert.fail("Unexpected RPC method")) {
  return createTestnet(S, release, async (url, opts) => {
    assert.equal(url, "https://soroban-testnet.stellar.org");
    assert.equal(opts.method, "POST");
    assert.equal(opts.credentials, "omit");
    assert.equal(opts.redirect, "error");
    const { method, params } = JSON.parse(opts.body);
    if (method === "getLedgerEntries" && params.keys.length === 2) {
      return ok(structuredClone(snapshot));
    }
    assert.notEqual(method, "sendTransaction");
    return ok(other(method, params));
  });
}

test("embedded receipt, SDK and both Wasm modules match the pinned release", () => {
  assert.deepEqual(embedded("award", "NS_AWARD"), packet);
  assert.deepEqual(proof.wasm, release);
  const bundled = embedded("wasm", "NS_WASM");
  for (const role of ["panel", "registry"]) {
    const bytes = Buffer.from(bundled[role], "base64");
    assert.deepEqual(bytes, asset("artifacts/nextseat_" + role + ".wasm"));
    assert.equal(hash(bytes), release[role]);
  }
});

for (const [i, value] of packets.entries()) {
  test("proposal " + i + " matches the Python packet, digest and on-chain motion", async () => {
    const actual = engine.project(i, null, value.policy);
    assert.deepEqual(actual, value);
    engine.checkPacket(actual);
    const ordered = Object.fromEntries(Object.entries(actual).reverse());
    ordered.policy = Object.fromEntries(Object.entries(actual.policy).reverse());
    assert.equal(engine.canonical(ordered), engine.canonical(value));
    assert.equal(hash(Buffer.from(engine.canonical(ordered), "utf8")), proof.motions[i]);
    assert.equal(engine.digest(actual), proof.motions[i]);
    const state = await fixture().inspect(bundle);
    assert.equal(state.motions[i], proof.motions[i]);
    assert.deepEqual(state.states[i], proof.final[i]);
    assert.deepEqual(state.awards[i], proof.awards[i]);
    assert.equal(state.awards[i] !== null, i === 0);
    for (const property of ["budgetUSD", "scope", "title", "version"]) {
      const altered = structuredClone(bundle);
      const proposal = altered.packets[i];
      proposal[property] += typeof proposal[property] === "string" ? "!" : 1;
      assert.notEqual(engine.digest(proposal), proof.motions[i]);
      await assert.rejects(fixture().inspect(altered), /proposal details/i);
    }
  });
}

test("non-ASCII text hashes the same way as the Python UTF-8 encoder", () => {
  const edited = { ...packets[0], scope: "Publish a café index and field notes for Łódź 📚." };
  engine.checkPacket(edited);
  // Produced with json.dumps(sort_keys=True, ensure_ascii=False, separators=(',',':')).
  assert.equal(engine.digest(edited),
    "2b79d66421c887a9bf8c191f1b7436f56c9f0f8a389da536a453a938660a9334");
});

test("invalid proposal fields, reviewer addresses and policies are refused", () => {
  for (const patch of [
    { index: 3 }, { schema: "nextseat/1" }, { round: "other" }, { version: 0 },
    { version: 1000 }, { budgetUSD: -1 }, { budgetUSD: 12.5 }, { budgetUSD: "12500" },
    { budgetUSD: 1e9 }, { title: "" }, { title: " extra" }, { scope: "a\nb" },
    { scope: "x".repeat(261) }, { scope: "a\u202Eb" }, { extra: true },
  ]) {
    assert.throws(() => engine.checkPacket({ ...packets[0], ...patch }));
  }
  for (const patch of [
    { order: proof.order.slice(1) }, { order: Array(6).fill(proof.admin) },
    { order: [...proof.order.slice(1), "invalid"] }, { masks: [1, 2] },
    { masks: [1, 2, 8] }, { masks: [1, 2, true] }, { threshold: 1 },
    { delay: 5 }, { window: 0 }, { bypass: true },
  ]) {
    const policy = { ...packets[0].policy, ...patch };
    assert.throws(() => engine.checkPacket({ ...packets[0], policy }));
  }
});

test("changes to the roster, alternates, packet order or count cannot pass inspection", async () => {
  for (const patch of [{ masks: [7, 7, 7] }, { order: [...proof.order].reverse() }]) {
    const candidate = structuredClone(bundle);
    Object.assign(candidate.packets[1].policy, patch);
    await assert.rejects(fixture().inspect(candidate), /proposal details|rules differ/i);
  }
  await assert.rejects(fixture().inspect({ ...bundle, packets: packets.slice(1) }), /three/i);
  await assert.rejects(fixture().inspect({ ...bundle, packets: [...packets].reverse() }),
    /proposal details/i);
});

test("registry and panel readback distinguishes a vote from a recorded award", async () => {
  const open = await fixture(before).inspect(bundle);
  assert.equal(open.states[0].votes, 3);
  assert.equal(open.states[0].finalized, false);
  assert.deepEqual(open.awards, [null, null, null]);
  const current = await fixture(after).inspect(bundle);
  assert.equal(current.ledger, record.ledger);
  assert.equal(current.awards[0].finalized, true);
  assert.equal(current.awards[0].rank, 3);
  const mismatched = structuredClone(before);
  const regKey = new S.Contract(registry).getFootprint().toXDR("base64");
  mismatched.entries = mismatched.entries.map(row =>
    row.key === regKey ? after.entries.find(other => other.key === regKey) : row);
  await assert.rejects(fixture(mismatched).inspect(bundle), /disagree/i);
});

test("legacy readback can return all three stored awards but cannot attest v2 packets", async () => {
  const legacy = json("site/data/proof.json");
  const snapshot = instances(json("site/data/evidence/record-atlas.json").receipt);
  const state = await fixture(snapshot).getInstances(legacy.panel, legacy.registry);
  assert.deepEqual(state.awards, legacy.awards);
  assert.deepEqual(state.states, legacy.final);
  await assert.rejects(fixture(snapshot).inspect({ ...legacy, packets }), /proposal details/i);
});

test("missing, swapped and different-code instances cannot pass inspection", async () => {
  for (const role of ["panel", "registry"]) {
    const snapshot = structuredClone(after);
    const key = new S.Contract(bundle[role]).getFootprint().toXDR("base64");
    const row = snapshot.entries.find(item => item.key === key);
    const body = Buffer.from(row.xdr, "base64");
    const offset = body.indexOf(Buffer.from(release[role], "hex"));
    assert(offset >= 0);
    body[offset] ^= 1; // Mock only the instance's referenced code hash.
    row.xdr = body.toString("base64");
    await assert.rejects(fixture(snapshot).inspect(bundle), /code differs/i);
    snapshot.entries = snapshot.entries.filter(item => item.key !== key);
    await assert.rejects(fixture(snapshot).inspect(bundle), /unavailable/i);
  }
  await assert.rejects(fixture().inspect({ ...bundle, panel: registry }), /addresses/i);
  await assert.rejects(fixture().inspect({ ...bundle, panel: registry, registry: panel }), /differs/i);
});

test("a stale revision, another seat or an unavailable signer stops before preflight", async () => {
  const api = fixture(before);
  const session = { bundle, signers: [] };
  await assert.rejects(api.decide(session, 0, 3, "approve", 1), /seat changed/i);
  await assert.rejects(api.decide(session, 0, 3, "approve", 2), /reviewer tab/i);
  session.signers[3] = { publicKey: () => proof.order[0] };
  await assert.rejects(api.decide(session, 0, 3, "approve", 2), /cannot act/i);
});

test("one-dollar and replay preflights build the saved calls and never sign", async () => {
  const state = meta(record).txChangesBefore.find(c => c.type === "ledgerEntryUpdated");
  const account = state.value.data.toXDR("base64");
  const admin = { publicKey: () => proof.admin };
  for (const [sid, snapshot, changed, expected] of [
    ["altered-budget", before, true, 10], ["replay", after, false, 15],
  ]) {
    const row = evidence[sid];
    const api = fixture(snapshot, (method, params) => {
      if (method === "getLedgerEntries") {
        assert.equal(params.keys.length, 1);
        return { entries: [{ key: params.keys[0], xdr: account }] };
      }
      assert.equal(method, "simulateTransaction");
      const parsed = xdr => S.TransactionBuilder.fromXDR(xdr, S.Networks.TESTNET);
      const tx = parsed(params.transaction);
      assert.equal(tx.signatures.length, 0);
      assert.equal(tx.source, proof.admin);
      assert.equal(tx.operations.length, 1);
      assert.equal(tx.operations[0].func.toXDR("base64"),
        parsed(row.requestXdr).operations[0].func.toXDR("base64"));
      return row.simulation;
    });
    const result = await api.decide({ bundle, admin }, 0, null, "record", 2, changed);
    assert.equal(result.code, expected);
    assert.equal(result.tx, null);
    assert.equal(result.ledger, row.simulation.latestLedger);
  }
});
