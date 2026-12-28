"use strict";
// A browser and Node adapter for the published protocol. Only Testnet is supported.
// Both the deployment and the independent reviewer re-read pinned contract code.
function createTestnet(S, release, fetchImpl = fetch) {
  const bytes = (data) => new TextEncoder().encode(data);
  const hex = (arr) =>
    Array.from(arr, (n) => n.toString(16).padStart(2, "0")).join("");
  const binary = (text) =>
    Uint8Array.from(text.match(/../g), (x) => parseInt(x, 16));
  const canonical = (obj) =>
    Array.isArray(obj)
      ? "[" + obj.map(canonical).join(",") + "]"
      : obj && typeof obj === "object"
        ? "{" +
          Object.keys(obj)
            .sort()
            .map((k) => JSON.stringify(k) + ":" + canonical(obj[k]))
            .join(",") +
          "}"
        : JSON.stringify(obj);
  const digest = (o) => hex(S.hash(bytes(canonical(o))));
  const pass = S.Networks.TESTNET,
    V = S.xdr.ScVal,
    U = V.scvU32.bind(V),
    vec = (xs) => V.scvVec(xs);
  const address = (id) => new S.Address(id).toScVal(),
    wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const testnet = "https://soroban-testnet.stellar.org";
  const ensure = (cond, msg) => {
    if (!cond) throw Error(msg);
  };
  const equal = (a, b) => canonical(a) === canonical(b);
  function project(index, form, policy) {
    const defaults = [
      [
        "Civic Archive",
        12500,
        "Digitize 200 public records and publish an open index.",
      ],
      [
        "Signal Garden",
        8600,
        "Install 12 air quality sensors and release monthly readings.",
      ],
      [
        "Open Atlas",
        7200,
        "Map 40 accessible transit stops and publish the survey data.",
      ],
    ][index];
    return {
      schema: "nextseat/2",
      round: "Open Works 01",
      index,
      title: form?.title ?? defaults[0],
      version: form?.version ?? 1,
      scope: form?.scope ?? defaults[2],
      budgetUSD: form?.budgetUSD ?? defaults[1],
      policy,
    };
  }
  function checkPacket(packet) {
    const p = packet?.policy;
    const goodText = (s, size) =>
      typeof s === "string" &&
      s.trim() === s &&
      s.length > 0 &&
      [...s].length <= size &&
      !/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069\uD800-\uDFFF]/u.test(s);
    ensure(
      packet?.schema === "nextseat/2" &&
        packet.round === "Open Works 01" &&
        [0, 1, 2].includes(packet.index) &&
        p,
      "Choose a NextSeat v2 proposal.",
    );
    ensure(
      goodText(packet.title, 60) && goodText(packet.scope, 260),
      "Use a title and a clear scope, without line breaks.",
    );
    ensure(
      Number.isSafeInteger(packet.version) &&
        packet.version > 0 &&
        packet.version <= 999 &&
        Number.isSafeInteger(packet.budgetUSD) &&
        packet.budgetUSD > 0 &&
        packet.budgetUSD <= 999999999,
      "Enter a positive budget in whole dollars and version from 1 to 999.",
    );
    ensure(
      p.threshold === 2 &&
        p.window === 120 &&
        p.delay === 6 &&
        p.order?.length === 6 &&
        Array.isArray(p.order) &&
        new Set(p.order).size === 6 &&
        p.order.every((key) => S.StrKey.isValidEd25519PublicKey(key)) &&
        Array.isArray(p.masks) &&
        p.masks.length === 3 &&
        p.masks.every((m) => Number.isInteger(m) && m >= 0 && m <= 7),
      "Unexpected panel rules or reviewer list.",
    );
    ensure(
      equal(
        packet,
        project(packet.index, packet, {
          threshold: p.threshold,
          window: p.window,
          delay: p.delay,
          order: p.order,
          masks: p.masks,
        }),
      ),
      "Unexpected proposal fields.",
    );
  }
  async function request(url, opts = {}, timeout = 22000) {
    const a = new AbortController(),
      tm = setTimeout(() => a.abort(), timeout);
    try {
      const r = await fetchImpl(url, {
        ...opts,
        signal: a.signal,
        redirect: "error",
        credentials: "omit",
      });
      ensure(
        r.ok,
        "Stellar Testnet is unavailable (" + r.status + "). Please retry.",
      );
      return await r.json();
    } finally {
      clearTimeout(tm);
    }
  }
  async function rpc(method, params) {
    const r = await request(testnet, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    ensure(
      r.result,
      "The Testnet RPC could not complete " + method + ". Please retry.",
    );
    return r.result;
  }
  const accountKey = (id) =>
    S.xdr.LedgerKey.account(
      new S.xdr.LedgerKeyAccount({
        accountId: S.Keypair.fromPublicKey(id).xdrPublicKey(),
      }),
    ).toXDR("base64");
  async function account(id) {
    const info = await rpc("getLedgerEntries", { keys: [accountKey(id)] });
    return info.entries.length
      ? new S.Account(
          id,
          S.xdr.LedgerEntryData.fromXDR(
            info.entries[0].xdr,
            "base64",
          ).value.seqNum.toString(),
        )
      : null;
  }
  async function getInstances(panel, registry) {
    ensure(
      [panel, registry].every((c) => S.StrKey.isValidContract(c)) &&
        panel !== registry,
      "Specify the two Testnet contract addresses.",
    );
    const keys = [panel, registry].map((id) =>
      new S.Contract(id).getFootprint().toXDR("base64"),
    );
    const r = await rpc("getLedgerEntries", { keys });
    const [a, b] = keys.map((key, i) => {
      const row = r.entries.find((entry) => entry.key === key);
      ensure(
        row,
        "Contract unavailable on Testnet. Its storage may have expired or the network may have reset.",
      );
      const data = S.xdr.LedgerEntryData.fromXDR(row.xdr, "base64").value;
      const instance = data.val.value;
      ensure(
        S.Address.fromScAddress(data.contract).toString() ===
          [panel, registry][i] &&
          instance.executable.type === "contractExecutableWasm" &&
          hex(instance.executable.value.value) ===
            release[i ? "registry" : "panel"],
        "Contract address or code differs from the reviewed release.",
      );
      return Object.fromEntries(
        (instance.storage || []).map((x) => [
          S.scValToNative(x.key),
          S.scValToNative(x.val),
        ]),
      );
    });
    ensure(b.panel === panel, "This registry points to a different panel.");
    const clean = (c) => ({ ...c, motion: hex(c.motion) });
    const config = a.round.config;
    return {
      ledger: Number(r.latestLedger),
      policy: {
        masks: config.masks,
        order: config.order,
        delay: config.delay,
        window: config.window,
        threshold: 2,
      },
      motions: config.motions.map(hex),
      states: a.round.cases.map(clean),
      awards: [0, 1, 2].map((i) => (b[i] ? clean(b[i]) : null)),
    };
  }
  async function inspect(bundle) {
    const { panel, registry, packets } = bundle;
    ensure(packets?.length === 3, "Three proposals are required.");
    const r = await getInstances(panel, registry);
    packets.forEach((item, i) => {
      checkPacket(item);
      ensure(
        item.index === i &&
          r.motions[i] === digest(item) &&
          r.states[i].motion === r.motions[i],
        "The proposal details do not match grant " + (i + 1) + " on Stellar.",
      );
      ensure(
        equal(r.policy, item.policy),
        "The on-chain rules differ from this proposal.",
      );
      if (r.awards[i])
        ensure(
          equal(r.awards[i], r.states[i]) && r.awards[i].finalized,
          "The registry and the panel disagree.",
        );
    });
    return r;
  }
  function build(source, operations) {
    const b = new S.TransactionBuilder(source, {
      fee: "1000",
      networkPassphrase: pass,
    });
    for (const op of operations) b.addOperation(op);
    return b.setTimeout(180).build();
  }
  async function publish(tx, signer) {
    ensure(
      tx.source === signer.publicKey() &&
        tx.networkPassphrase === pass &&
        BigInt(tx.fee) < 100000000n,
      "Unexpected Testnet signing request.",
    );
    tx.sign(signer);
    const hash = hex(tx.hash()),
      payload = tx.toXDR();
    const res = await rpc("sendTransaction", { transaction: payload });
    ensure(
      res.hash === hash && ["PENDING", "DUPLICATE"].includes(res.status),
      "Testnet did not accept the transaction. Refresh the ledger before trying again.",
    );
    for (let n = 0; n < 60; n++) {
      await wait(1500);
      const row = await rpc("getTransaction", { hash });
      if (row.status === "NOT_FOUND") continue;
      ensure(
        row.status === "SUCCESS" &&
          row.txHash === hash &&
          row.envelopeXdr === payload,
        "The transaction did not succeed on Testnet. Refresh and check the current state.",
      );
      return { tx: hash, ledger: row.ledger };
    }
    throw Error("Testnet is slow. Check " + hash + " before trying again.");
  }
  async function invoke(signer, op) {
    const acc = await account(signer.publicKey());
    ensure(acc, "This reviewer account is not funded in this round.");
    const raw = build(acc, [op]),
      sim = await rpc("simulateTransaction", { transaction: raw.toXDR() });
    if (sim.error) {
      const match = sim.error.match(/Error\(Contract,\s*#(\d+)\)/);
      if (match) return { code: +match[1], tx: null, ledger: sim.latestLedger };
      throw Error("Testnet preflight failed. Check the round and try again.");
    }
    const val = S.scValToNative(V.fromXDR(sim.results[0].xdr, "base64"));
    const signed = await publish(
      S.rpc.assembleTransaction(raw, sim).build(),
      signer,
    );
    return { ...signed, val };
  }
  async function start(form, masks, external, onStatus, wasms) {
    const admin = S.Keypair.random(),
      signers = Array.from({ length: 6 }, () => S.Keypair.random());
    if (external) {
      ensure(
        S.StrKey.isValidEd25519PublicKey(external),
        "Use a fresh Testnet reviewer address from the reviewer tab.",
      );
      ensure(
        !(await account(external)),
        "That address already has an account. Generate a fresh reviewer address for this round.",
      );
      signers[1] = null;
    }
    const policy = {
      masks: [...masks],
      order: signers.map((s) => (s ? s.publicKey() : external)),
      delay: 6,
      window: 120,
      threshold: 2,
    };
    const packets = [0, 1, 2].map((i) => project(i, i ? null : form, policy));
    packets.forEach(checkPacket);
    ensure(
      new Set(packets.map((x) => x.title)).size === 3,
      "Use distinct grant titles.",
    );
    const setup = [];
    onStatus("Funding the Testnet organizer", 1);
    const network = await rpc("getNetwork", {});
    ensure(network.passphrase === pass, "Unexpected network.");
    await request(
      "https://friendbot.stellar.org/?addr=" + admin.publicKey(),
      {},
      65000,
    );
    let funded;
    for (let i = 0; i < 18 && !funded; i++) {
      funded = await account(admin.publicKey());
      if (!funded) await wait(1400);
    }
    ensure(funded, "Friendbot funding is still pending. Try again later.");
    onStatus("Creating six reviewer accounts", 2);
    setup.push({
      label: "Reviewer accounts",
      ...(await publish(
        build(
          funded,
          policy.order.map((destination) =>
            S.Operation.createAccount({ destination, startingBalance: "100" }),
          ),
        ),
        admin,
      )),
    });
    async function deploy(role, args) {
      onStatus(
        role === "panel"
          ? "Deploying your panel"
          : "Binding the award registry",
        role === "panel" ? 3 : 4,
      );
      const wasm = Uint8Array.from(atob(wasms[role]), (x) => x.charCodeAt(0));
      ensure(
        hex(S.hash(wasm)) === release[role],
        "Bundled contract does not match the reviewed release.",
      );
      const op = S.Operation.uploadContractWasm({ wasm });
      const upload = await invoke(admin, op);
      ensure(
        upload.tx && hex(upload.val) === release[role],
        "Contract upload failed.",
      );
      setup.push({
        label: role + " code",
        tx: upload.tx,
        ledger: upload.ledger,
      });
      const create = S.Operation.createCustomContract({
        address: new S.Address(admin.publicKey()),
        wasmHash: binary(release[role]),
        constructorArgs: args,
      });
      const result = await invoke(admin, create);
      ensure(
        result.tx && S.StrKey.isValidContract(result.val),
        "Contract deployment failed.",
      );
      setup.push({
        label: role + " instance",
        tx: result.tx,
        ledger: result.ledger,
      });
      return result.val;
    }
    const panel = await deploy("panel", [
      vec(policy.order.map(address)),
      vec(packets.map((x) => V.scvBytes(binary(digest(x))))),
      vec(policy.masks.map((x) => U(x))),
      U(policy.window),
      U(policy.delay),
    ]);
    const registry = await deploy("registry", [address(panel)]),
      bundle = { panel, registry, packets };
    onStatus("Reading the deployed rules", 5);
    const state = await inspect(bundle);
    return { bundle, admin, signers, setup, state };
  }
  async function decide(session, i, rank, fn, revision, extraDollar = false) {
    const { bundle, admin, signers } = session;
    ensure(
      ["approve", "accept", "leave", "timeout", "record"].includes(fn) &&
        [0, 1, 2].includes(i),
      "Unknown panel action.",
    );
    const s = await inspect(bundle),
      c = s.states[i];
    ensure(
      c.rev === revision,
      "The seat changed. Read the new offer before signing.",
    );
    const signer = fn === "record" || fn === "timeout" ? admin : signers[rank];
    ensure(signer, "This seat signs from its own reviewer tab.");
    if (fn !== "record" && fn !== "timeout")
      ensure(
        s.policy.order[rank] === signer.publicKey(),
        "This address cannot act for the selected seat.",
      );
    const args = [U(i)];
    if (fn !== "record") args.push(U(fn === "timeout" ? c.rank : rank));
    args.push(U(c.rev));
    const pack = { ...bundle.packets[i] };
    if (extraDollar) pack.budgetUSD += 1;
    if (fn === "approve" || fn === "record")
      args.push(V.scvBytes(binary(digest(pack))));
    const target = fn === "record" ? bundle.registry : bundle.panel;
    const result = await invoke(
      signer,
      new S.Contract(target).call(fn, ...args),
    );
    return {
      tx: result.tx,
      code: result.code || null,
      ledger: result.ledger,
      i,
      fn,
      rank,
      extraDollar,
    };
  }
  return {
    digest,
    canonical,
    checkPacket,
    project,
    inspect,
    getInstances,
    account,
    build,
    start,
    decide,
    hex,
    equal,
  };
}
if (typeof module !== "undefined") module.exports = createTestnet;
