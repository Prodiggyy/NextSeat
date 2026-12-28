"use strict";
// NextSeat v3. One independently funded proposal per review. Browser and CLI
// use the same pinned Wasm, receipt checks and Testnet-only transaction path.
function createReview(S, net, release) {
  const { rpc, account, request, build, publish, invoke, hex, digest, equal } =
    net;
  const { ScVal: V } = S.xdr,
    u = (n) => V.scvU32(n),
    key = (id) => new S.Address(id).toScVal(),
    bin = (h) => Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16)),
    raw = (h) => V.scvBytes(bin(h));
  const token = S.Asset.native().contractId(S.Networks.TESTNET);
  const names = ["Ari", "Bea", "Cam", "Dee", "Eli", "Flo"];
  const defaultForm = {
    title: "Civic Archive",
    scope: "Digitize 200 public records and publish an open index.",
    budgetUSD: 12500,
    version: 1,
    size: 3,
    threshold: 2,
    mask: 7,
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const check = (b, m) => {
    if (!b) throw Error(m);
  };
  function validate(form) {
    const { title, scope, budgetUSD, version, size, threshold, mask } = form;
    for (const [str, n] of [
      [title, 60],
      [scope, 260],
    ])
      check(
        typeof str === "string" &&
          str.trim() === str &&
          str.length > 0 &&
          str.length <= n &&
          !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(
            str,
          ),
        "Use a short title and a one-line description of the work.",
      );
    check(
      Number.isInteger(budgetUSD) &&
        budgetUSD > 0 &&
        budgetUSD <= 999999999 &&
        Number.isInteger(version) &&
        version > 0 &&
        version <= 999,
      "Use a whole dollar amount and a version from 1 to 999.",
    );
    check(
      [2, 3].includes(size) &&
        Number.isInteger(threshold) &&
        threshold >= 1 &&
        threshold <= size &&
        Number.isInteger(mask) &&
        mask >= 0 &&
        mask <= 7,
      "Check the panel size, backup reviewers and approval rule.",
    );
    check(
      equal(form, { title, scope, budgetUSD, version, size, threshold, mask }),
      "Unexpected fields in the proposal.",
    );
  }
  function validatePacket(p) {
    check(
      p &&
        p.schema === "nextseat/3" &&
        p.network === S.Networks.TESTNET &&
        p.token === token &&
        p.amount === "10000000" &&
        p.window === 120 &&
        p.delay === 6,
      "This file is not a NextSeat Testnet review.",
    );
    validate(p.form);
    check(Array.isArray(p.order) && p.order.length === 6, "Missing reviewers.");
    const ids = [...p.order, p.sponsor, p.recipient];
    check(
      new Set(ids).size === 8 &&
        ids.every(
          (k) => typeof k === "string" && S.StrKey.isValidEd25519PublicKey(k),
        ),
      "The review requires distinct Testnet accounts.",
    );
    check(
      Object.keys(p).sort().join(",") ===
        "amount,delay,form,network,order,recipient,schema,sponsor,token,window",
      "Unexpected proposal fields.",
    );
  }
  function compare(bundle, review, grant, pin) {
    const { panel, sponsor, packet: p } = bundle;
    validatePacket(p);
    check(
      pin === sponsor,
      "The sponsor address does not match the one you entered.",
    );
    const motion = digest(p);
    check(
      grant.panel === panel &&
        grant.sponsor === p.sponsor &&
        grant.token === token &&
        grant.recipient === p.recipient &&
        String(grant.amount) === p.amount &&
        hex(grant.motion) === motion &&
        typeof grant.paid === "boolean",
      "The sponsor’s terms differ from this file.",
    );
    check(
      hex(review.motion) === motion &&
        equal(p.order, review.order) &&
        review.window === p.window &&
        review.delay === p.delay &&
        ["size", "mask", "threshold"].every((k) => p.form[k] === review[k]),
      "The proposal or its reviewers differ from the panel on Stellar.",
    );
    check(
      !grant.paid || review.result === 1,
      "The sponsor and panel disagree.",
    );
    return { ...review, motion, paid: grant.paid };
  }
  async function inspect(bundle, pin) {
    const { panel, sponsor } = bundle;
    check(
      pin === sponsor &&
        [panel, sponsor].every((id) => S.StrKey.isValidContract(id)) &&
        panel !== sponsor,
      "Check the contract addresses. Enter the original sponsor address separately.",
    );
    validatePacket(bundle.packet);
    const keys = [panel, sponsor].map((id) =>
      new S.Contract(id).getFootprint().toXDR("base64"),
    );
    const r = await rpc("getLedgerEntries", { keys });
    const [review, grant] = keys.map((k, i) => {
      const row = r.entries.find((x) => x.key === k);
      check(
        row,
        "Stellar Testnet no longer has this contract. Check the address or start a fresh review.",
      );
      const data = S.xdr.LedgerEntryData.fromXDR(row.xdr, "base64").value,
        instance = data.val.value;
      check(
        S.Address.fromScAddress(data.contract).toString() ===
          [panel, sponsor][i] &&
          instance.executable.type === "contractExecutableWasm" &&
          hex(instance.executable.value.value) ===
            release.hashes[i ? "sponsor" : "review"],
        "Stellar returned different contract code. Check the release.",
      );
      const field = instance.storage.find(
        (x) => S.scValToNative(x.key) === (i ? "grant" : "review"),
      );
      check(field, "Missing contract state.");
      return S.scValToNative(field.val);
    });
    return {
      ...compare(bundle, review, grant, pin),
      ledger: Number(r.latestLedger),
    };
  }
  async function start(form = defaultForm, status = () => {}, guest = "") {
    validate(form);
    const admin = S.Keypair.random(),
      bank = S.Keypair.random(),
      recipient = S.Keypair.random().publicKey();
    const signers = names.map(() => S.Keypair.random());
    if (guest) {
      check(
        S.StrKey.isValidEd25519PublicKey(guest) && !(await account(guest)),
        "Use a new public address from Bea’s reviewer tab.",
      );
      signers[1] = null;
    }
    const packet = {
      schema: "nextseat/3",
      network: S.Networks.TESTNET,
      form: { ...form },
      order: signers.map((k) => (k ? k.publicKey() : guest)),
      sponsor: bank.publicKey(),
      recipient,
      amount: "10000000",
      token,
      delay: 6,
      window: 120,
    };
    validatePacket(packet);
    const motion = digest(packet),
      events = [];
    const record = (label, x) => {
      check(x.tx, "Stellar declined " + label + " (code " + x.code + ").");
      events.push({ label, tx: x.tx, ledger: x.ledger });
    };
    status("Getting free test tokens from Stellar…");
    check(
      (await rpc("getNetwork", {})).passphrase === packet.network,
      "Only Stellar Testnet is supported.",
    );
    await request(
      "https://friendbot.stellar.org/?addr=" + admin.publicKey(),
      {},
      65000,
    );
    let source;
    for (let i = 0; i < 20 && !source; i++) {
      source = await account(admin.publicKey());
      if (!source) await wait(1200);
    }
    check(source, "Test tokens have not arrived. Try again in a minute.");
    status("Creating reviewer, sponsor and recipient accounts…");
    record(
      "Create test accounts",
      await publish(
        build(
          source,
          [...packet.order, packet.sponsor, recipient].map((destination) =>
            S.Operation.createAccount({ destination, startingBalance: "20" }),
          ),
        ),
        admin,
      ),
    );
    async function deploy(name, args) {
      status(
        name === "review"
          ? "Publishing the review rules…"
          : "Connecting the sponsor to this panel…",
      );
      const wasm = Uint8Array.from(atob(release.wasm[name]), (x) =>
        x.charCodeAt(0),
      );
      check(
        hex(S.hash(wasm)) === release.hashes[name],
        "The contract file differs from this release.",
      );
      const upload = await invoke(
        admin,
        S.Operation.uploadContractWasm({ wasm }),
      );
      record("Upload " + name, upload);
      check(hex(upload.val) === release.hashes[name], "Upload did not match.");
      const instance = await invoke(
        admin,
        S.Operation.createCustomContract({
          address: new S.Address(admin.publicKey()),
          wasmHash: bin(release.hashes[name]),
          constructorArgs: args,
        }),
      );
      record("Deploy " + name, instance);
      return instance.val;
    }
    const panel = await deploy("review", [
      V.scvVec(packet.order.map(key)),
      raw(motion),
      u(form.size),
      u(form.threshold),
      u(form.mask),
      u(packet.delay),
      u(packet.window),
    ]);
    const sponsor = await deploy("sponsor", [
      key(panel),
      key(packet.sponsor),
      key(token),
      key(recipient),
      S.nativeToScVal(BigInt(packet.amount), { type: "i128" }),
      raw(motion),
    ]);
    const bundle = { packet, panel, sponsor };
    status("Checking both contracts on Stellar…");
    return {
      admin,
      bank,
      signers,
      bundle,
      events,
      state: await inspect(bundle, sponsor),
    };
  }
  function requestOp(bundle, fn, rank, rev, form) {
    check(
      [
        "approve",
        "reject",
        "leave",
        "accept",
        "timeout",
        "seal",
        "release",
      ].includes(fn),
      "Unknown review action.",
    );
    const args = [];
    if (!["seal", "timeout", "release"].includes(fn)) args.push(u(rank));
    if (fn !== "release") args.push(u(rev));
    if (["approve", "reject", "seal", "release"].includes(fn))
      args.push(raw(digest({ ...bundle.packet, form })));
    return new S.Contract(
      fn === "release" ? bundle.sponsor : bundle.panel,
    ).call(fn, ...args);
  }
  async function simulate(bundle, form, pin) {
    validate(form);
    const state = await inspect(bundle, pin);
    const source = await account(bundle.packet.sponsor);
    check(source, "The Testnet sponsor account has expired.");
    const tx = build(source, [
      requestOp(bundle, "release", -1, state.rev, form),
    ]);
    const res = await rpc("simulateTransaction", { transaction: tx.toXDR() });
    const match = res.error?.match(/Error\(Contract,\s*#(\d+)\)/);
    check(
      !res.error || match,
      "The sponsor test could not run. Check the network and retry.",
    );
    return {
      code: match ? +match[1] : 0,
      ledger: res.latestLedger,
      tx: null,
      paid: state.paid,
      result: state.result,
      matches: equal(form, bundle.packet.form),
    };
  }
  async function act(session, fn, rank = -1) {
    const { bundle, signers, admin, bank } = session;
    const fresh = await inspect(bundle, bundle.sponsor);
    check(
      fresh.rev === session.state.rev,
      "A seat changed. Refresh the votes and try again.",
    );
    const signer =
      fn === "release"
        ? bank
        : ["seal", "timeout"].includes(fn)
          ? admin
          : signers[rank];
    check(signer, "Sign this action on the reviewer’s device.");
    if (fn === "release")
      check(
        signer.publicKey() === bundle.packet.sponsor,
        "Use the original sponsor account.",
      );
    if (rank >= 0)
      check(
        bundle.packet.order[rank] === signer.publicKey(),
        "This reviewer needs to sign separately.",
      );
    const out = await invoke(
      signer,
      requestOp(bundle, fn, rank, fresh.rev, bundle.packet.form),
    );
    const event = {
      label: fn,
      rank,
      ledger: out.ledger,
      tx: out.tx,
      code: out.code || 0,
    };
    session.events.push(event);
    session.state = await inspect(bundle, bundle.sponsor);
    return event;
  }
  function receipt(session) {
    const s = session.state;
    check(s.result !== 0, "Record the final decision first.");
    return {
      schema: "nextseat/decision-3",
      bundle: session.bundle,
      decision: {
        motion: s.motion,
        result: s.result,
        rev: s.rev,
        votes: s.votes,
        no: s.no,
        active: s.active,
      },
    };
  }
  async function verify(doc, pin) {
    check(
      doc?.schema === "nextseat/decision-3" && doc.bundle && doc.decision,
      "Choose a downloaded NextSeat decision.",
    );
    const state = await inspect(doc.bundle, pin);
    check(
      equal(receipt({ bundle: doc.bundle, state }), doc),
      "This file differs from the final panel decision.",
    );
    return state;
  }
  return {
    start,
    inspect,
    act,
    simulate,
    receipt,
    verify,
    validate,
    validatePacket,
    compare,
    names,
    defaultForm,
    token,
  };
}
if (typeof module !== "undefined") module.exports = createReview;
