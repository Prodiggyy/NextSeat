// node --test scripts/test-review.cjs
// Offline V3 browser checks. Synthetic state, real SDK XDR. No private keys,
// deployment, signatures, simulations, payments or external services.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { createHash } = require("node:crypto");
const forbidden = () => assert.fail("Unexpected network or signing operation");
globalThis.fetch = forbidden;
const S = require("../site/vendor/stellar-sdk.min.js");
const createReview = require("../site/review.js");
const base = require("../site/testnet.js")(S, {}, forbidden);
const { proof, evidence } = require("../examples/packet/receipt.json");
const recipient = require("../site/data/proof.json").admin;
const net = { ...base, rpc: forbidden, account: forbidden, request: forbidden,
  invoke: forbidden, publish: forbidden, build: forbidden };
const api = createReview(S, net, {});
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const sorted = value => Array.isArray(value) ? value.map(sorted) :
  value && typeof value === "object"
    ? Object.fromEntries(Object.keys(value).sort().map(k => [k, sorted(value[k])])) : value;

function embedded(name) {
  const file = path.resolve(__dirname, "../site/data/" + name + ".js");
  const text = fs.readFileSync(file, "utf8").trim();
  const tag = "globalThis.NS_" + name.toUpperCase() + "=";
  assert(text.startsWith(tag));
  return JSON.parse(text.slice(tag.length).replace(/;$/, ""));
}

test("embedded V3 code and both release hashes match the shipped Wasm files", () => {
  const { hashes, wasm } = embedded("release");
  for (const role of ["review", "sponsor"]) {
    const file = path.resolve(__dirname, "../artifacts/nextseat_" + role + ".wasm");
    const bytes = fs.readFileSync(file);
    assert.deepEqual(Buffer.from(wasm[role], "base64"), bytes);
    assert.equal(sha(bytes), hashes[role]);
  }
});

test("the saved milestone decision covers the exact V3 terms and active reviewers", () => {
  const { decision: doc } = embedded("milestone");
  const { decision: d, bundle: { packet } } = doc;
  assert.equal(doc.schema, "nextseat/decision-3");
  api.validatePacket(packet);
  assert.equal(d.motion, sha(Buffer.from(JSON.stringify(sorted(packet)), "utf8")));
  assert.equal(base.digest(packet), d.motion);
  const seats = bits => packet.order.filter((_, i) => bits & (1 << i)).length;
  assert.equal(seats(d.active), packet.form.size);
  assert.equal((d.votes | d.no) & ~d.active, 0);
  assert.equal(d.votes & d.no, 0);
  assert.equal(d.result, 1);
  assert(seats(d.votes) >= packet.form.threshold);
});

function fixture(changes = {}, order = proof.order) {
  const form = { ...api.defaultForm, ...changes };
  const packet = { schema: "nextseat/3", network: S.Networks.TESTNET, form, order: [...order],
    sponsor: proof.admin, recipient, amount: "10000000",
    token: S.Asset.native().contractId(S.Networks.TESTNET), delay: 6, window: 120 };
  const bundle = { packet, panel: proof.panel, sponsor: proof.registry };
  const digest = sha(Buffer.from(JSON.stringify(sorted(packet)), "utf8"));
  const motion = Uint8Array.from(Buffer.from(digest, "hex"));
  const { size, threshold, mask } = form;
  const review = { motion, order: [...order], window: 120, delay: 6, size, mask, threshold,
    active: (1 << size) - 1, votes: (1 << threshold) - 1, no: 0, rev: 0, result: 1,
    pending: 0, deadline: 0, excluded: 0, ready: 100 };
  const grant = { motion, panel: bundle.panel, sponsor: packet.sponsor, token: packet.token,
    recipient, amount: 10000000n, paid: false };
  return { bundle, packet, digest, review, grant, pin: bundle.sponsor };
}

test("custom Unicode scope, reviewer priority and version bind to the whole packet", () => {
  const f = fixture({ title: "Open Library", scope: "Index 80 books in Łódź 📚.",
    version: 7, budgetUSD: 26500, size: 2, threshold: 2, mask: 5 });
  api.validatePacket(f.packet);
  assert.equal(base.digest(f.packet), f.digest);
  const reordered = Object.fromEntries(Object.entries(f.packet).reverse());
  assert.equal(base.digest(reordered), f.digest);
  const swapped = fixture(f.packet.form, [...proof.order].reverse());
  api.validatePacket(swapped.packet);
  assert.notEqual(swapped.digest, f.digest);
  const state = api.compare(f.bundle, f.review, f.grant, f.pin);
  assert.equal(state.motion, f.digest);
  assert.equal(state.paid, false);
});

test("all 40 panel size, threshold and backup combinations match their packets", () => {
  const digests = new Set();
  for (const size of [2, 3]) for (let threshold = 1; threshold <= size; threshold++)
    for (let mask = 0; mask <= 7; mask++) {
      const f = fixture({ size, threshold, mask });
      const state = api.compare(f.bundle, f.review, f.grant, f.pin);
      assert.equal(state.motion, f.digest);
      digests.add(state.motion);
    }
  assert.equal(digests.size, 40);
});

test("form boundaries, invalid thresholds and ambiguous extra fields", () => {
  const form = api.defaultForm;
  api.validate({ ...form, title: "a".repeat(60), scope: "b".repeat(260),
    version: 999, budgetUSD: 999999999 });
  for (const patch of [
    { title: " " }, { title: "a".repeat(61) }, { scope: "b".repeat(261) },
    { title: "hidden\ntext" }, { scope: "trim me " }, { scope: "" }, { scope: "\u202e" },
    { budgetUSD: 0 }, { budgetUSD: 1.5 }, { budgetUSD: "5" }, { budgetUSD: 1000000000 },
    { version: 0 }, { version: 1000 }, { version: 1.5 }, { size: 1 }, { size: 4 },
    { threshold: 0 }, { threshold: 1.5 }, { size: 2, threshold: 3 },
    { mask: -1 }, { mask: 8 }, { mask: 1.5 }, { extra: true },
  ]) assert.throws(() => api.validate({ ...form, ...patch }), JSON.stringify(patch));
});

test("roster, network, sponsor account, recipient and review policy must match", () => {
  const { packet: p } = fixture();
  for (const patch of [
    { schema: "nextseat/2" }, { network: S.Networks.PUBLIC }, { token: proof.panel },
    { amount: "10000001" }, { amount: 10000000 }, { delay: 5 }, { window: 121 },
    { order: p.order.slice(1) }, { order: p.order.map(() => p.order[0]) },
    { order: [proof.panel, ...p.order.slice(1)] }, { sponsor: p.order[5] },
    { recipient: p.sponsor }, { recipient: "" }, { other: 3 },
  ]) assert.throws(() => api.validatePacket({ ...p, ...patch }), JSON.stringify(patch));
});

test("a one-dollar change and all other changed form fields fail against existing terms", () => {
  const f = fixture();
  for (const patch of [{ budgetUSD: 12501 }, { version: 2 }, { title: "Other" },
    { scope: "Digitize only 100 records." }, { mask: 6 }, { size: 2 }, { threshold: 3 }]) {
    const altered = fixture(patch);
    api.validatePacket(altered.packet);
    assert.notEqual(altered.digest, f.digest);
    assert.throws(() => api.compare(altered.bundle, f.review, f.grant, f.pin));
  }
});

test("independent sponsor address and both contract states have to agree", () => {
  const f = fixture();
  const compare = (panel, grant, pin = f.pin) =>
    api.compare(f.bundle, { ...f.review, ...panel }, { ...f.grant, ...grant }, pin);
  assert.throws(() => compare({}, {}, proof.panel));
  for (const patch of [{ size: 2 }, { mask: 4 }, { threshold: 1 }, { delay: 7 },
    { window: 100 }, { order: [...f.packet.order].reverse() }, { motion: new Uint8Array(32) }])
    assert.throws(() => compare(patch, {}));
  for (const patch of [{ sponsor: recipient }, { panel: proof.registry }, { amount: 1n },
    { recipient: proof.admin }, { paid: 1 }, { token: proof.panel }, { motion: new Uint8Array(32) }])
    assert.throws(() => compare({}, patch));
  assert.throws(() => compare({ result: 2 }, { paid: true }));
  assert.throws(() => compare({ result: 0 }, { paid: true }));
  assert.equal(compare({ result: 2 }, {}).result, 2);
});

// Use two saved V2 contract entries as XDR containers only. Replace all storage
// with synthetic V3 fields. This tests decoding and comparison, not V3 execution.
function offline(f) {
  const V = S.xdr.ScVal;
  const field = (name, val) => new S.xdr.ScMapEntry({ key: V.scvSymbol(name), val });
  function encode(v) {
    if (Array.isArray(v)) return V.scvVec(v.map(encode));
    if (v instanceof Uint8Array) return V.scvBytes(v);
    if (typeof v === "string") return new S.Address(v).toScVal();
    if (typeof v === "bigint") return S.nativeToScVal(v, { type: "i128" });
    if (typeof v === "boolean") return V.scvBool(v);
    return V.scvU32(v);
  }
  const meta = S.xdr.TransactionMeta.fromXDR(evidence["record-archive"].receipt.resultMetaXdr, "base64");
  const entries = meta.value.operations[0].changes
    .filter(c => c.type === "ledgerEntryUpdated" && c.value.data.type === "contractData")
    .map(({ value: { data } }) => {
      const id = S.Address.fromScAddress(data.value.contract).toString();
      const name = id === f.bundle.panel ? "review" : "grant";
      const fields = Object.keys(f[name]).sort().map(k => field(k, encode(f[name][k])));
      data.value.val.value.storage = [field(name, V.scvMap(fields))];
      return { key: new S.Contract(id).getFootprint().toXDR("base64"), xdr: data.toXDR("base64") };
    });
  const release = { hashes: { review: proof.wasm.panel, sponsor: proof.wasm.registry } };
  const rpc = async (method, { keys }) => {
    assert.equal(method, "getLedgerEntries");
    assert.equal(keys.length, 2);
    return { latestLedger: 120, entries: [...entries].reverse() };
  };
  return { entries, release, reader: createReview(S, { ...net, rpc }, release) };
}

test("read-only XDR round trip preserves replacement votes, rejections and proposal version", async () => {
  const f = fixture({ size: 2, threshold: 2, version: 2 });
  // Bea left, Dee took the seat and voted no. An affirmative result is impossible.
  Object.assign(f.review, { active: 9, votes: 1, no: 8, rev: 2, result: 2, excluded: 2 });
  const { reader } = offline(f);
  const state = await reader.inspect(f.bundle, f.pin);
  assert.equal(state.ledger, 120);
  const doc = reader.receipt({ state, bundle: f.bundle });
  assert.deepEqual(doc.decision, { motion: f.digest, result: 2, votes: 1, no: 8, rev: 2, active: 9 });
  assert.deepEqual(await reader.verify(JSON.parse(JSON.stringify(doc)), f.pin), state);
  for (const patch of [{ votes: 3 }, { no: 0 }, { active: 3 }, { rev: 1 }, { result: 1 }])
    await assert.rejects(reader.verify({ ...doc, decision: { ...doc.decision, ...patch } }, f.pin));
  assert.throws(() => reader.receipt({ state: { ...state, result: 0 }, bundle: f.bundle }));
});

test("a wrong address, missing entry or different code stops a local inspection", async () => {
  const f = fixture();
  await assert.rejects(api.inspect(f.bundle, f.bundle.panel), /address/i);
  const { reader, entries, release } = offline(f);
  const state = await reader.inspect(f.bundle, f.pin);
  assert.equal(state.result, 1);
  const doc = reader.receipt({ bundle: f.bundle, state });
  await assert.rejects(reader.verify({ ...doc, schema: "nextseat/decision-2" }, f.pin));
  release.hashes.sponsor = "0".repeat(64);
  await assert.rejects(reader.verify(doc, f.pin), /code/i);
  release.hashes.sponsor = proof.wasm.registry;
  entries.pop();
  await assert.rejects(reader.verify(doc, f.pin), /contract/i);
});
