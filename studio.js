"use strict";
const studio = (function () {
  const api = createTestnet(StellarSdk, window.NS_PROOF.wasm);
  const people = ["Ari", "Bea", "Cam", "Dee", "Eli", "Flo"];
  const escape = (x) =>
    String(x).replace(
      /[&<>"']/g,
      (k) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[k],
    );
  const usd = (n) => "$" + Number(n).toLocaleString("en-US");
  const defaults = {
    title: "Civic Archive",
    budgetUSD: 12500,
    scope: "Digitize 200 public records and publish an open index.",
    version: 1,
  };
  const input = (name, title, value, size, extra = "") =>
    `<label>${title}<input name="${name}" value="${escape(value)}" maxlength="${size}" ${extra} required></label>`;
  const errors = {
    3: "This request uses an old seat revision.",
    4: "That seat belongs to a different reviewer.",
    6: "The offer has expired.",
    7: "The deadline hasn’t passed.",
    8: "The replacement hasn’t accepted.",
    9: "A reviewer is missing.",
    10: "The proposal terms do not match.",
    11: "That approval already counts.",
    12: "The second approval is missing.",
    13: "The review period is still open.",
    14: "This decision is final.",
    15: "The registry already holds this award.",
  };
  const money = (n) => usd(n) + " USD";
  const ctrl = (txt, act, cls = "text", attrs = "") =>
    button(txt, `data-studio="${act}" ${attrs}`, cls);
  const $id = (s) => document.getElementById(s);
  const protect = (msg) =>
    msg instanceof Error && msg.message
      ? escape(msg.message).slice(0, 250)
      : "Testnet did not respond. Refresh the decision before retrying.";
  let draft = { ...defaults },
    owner = null,
    reviewer = null,
    external = "",
    pairing = null,
    pairID = "",
    guest = null,
    active = 0,
    waiting = false,
    progress = "",
    issue = "",
    history = [],
    refreshTimer,
    roundNumber = 0;
  let mode = "solo",
    shareOpen = false,
    authError = "",
    updateId = 0;
  const inRoom = () => page === "live" || page === "reviewer";
  const accountName = (n, s) =>
    n === 1 && (!s?.signers[1] || s === guest) ? "Bea · guest" : people[n];
  const reduceBundle = (b) => ({
    panel: b.panel,
    registry: b.registry,
    packets: b.packets,
  });
  function setup() {
    main.innerHTML = `<section class="deskhead"><div>${label("Live round · Stellar Testnet")}<h1>Put a grant to a vote.</h1><p>Draft the proposal and choose who signs. You can play every role or let a second tab cast its own vote.</p></div>${link("Check a finished award " + icon("right"), "terms", "outline")}</section>
  <form class="lab new-panel" id="new-panel">
    <section class="paper brief"><div class="sectionhead"><h2>What’s up for a vote?</h2></div>
    ${input("title", "Proposal title", draft.title, 60, 'autocomplete="off"')}
    <label>Deliverable<textarea maxlength="260" name="scope" rows="3" required>${escape(draft.scope)}</textarea></label>
    <div class="amounts">${input("amount", "Requested USD", draft.budgetUSD, 9, 'type="number" min="1" max="999999999" step="1"')}${input("version", "Version", draft.version, 3, 'type="number" min="1" max="999"')}</div>
    <div class="enroll"><span>Eligible substitutes</span>${link("Edit rules " + icon("right"), "matches")}</div>
    <div class="compact-rules">${[draft.title, "Signal Garden", "Open Atlas"]
      .map(
        (title, i) =>
          `<div><span ${i === 0 ? 'id="typedTitle"' : ""}>${escape(title)}</span><b>${
            people
              .slice(3)
              .filter((_, j) => masks[i] & (1 << j))
              .join(", ") || "None"
          }</b></div>`,
      )
      .join("")}</div>
    </section>
    <section class="paper output operator"><h2>Who holds the keys?</h2><p>Two of three reviewers must approve. After six ledgers, the registry can seal the award.</p>
    <div class="option"><label><input type="radio" name="mode" value="solo" ${mode === "solo" ? "checked" : ""}><span><strong>Run it myself</strong><small>Control every disposable account in this tab.</small></span></label>
    <label><input type="radio" name="mode" value="paired" ${mode === "paired" ? "checked" : ""}><span><strong>Give Bea a separate key</strong><small>Use a second tab or another device to cast Bea’s vote.</small></span></label></div>
    <div id="guest-controls" ${mode === "solo" ? "hidden" : ""}>
    <a href="#reviewer/${pairID}" target="_blank" rel="noopener" class="text">Open reviewer tab ${icon("out")}</a>
    <label>Bea’s public address<input maxlength="56" autocomplete="off" spellcheck="false" placeholder="G…" name="guest" value="${escape(external)}"></label>
    <p class="hint" id="paired-state">${external ? "Address received. Keep the reviewer tab open." : "A new tab on this browser can pair automatically. For another device, open the reviewer page there and paste its new public address here."}</p></div>
    <p class="notice">Use example data only. Proposal details stay in the page and exported files. Stellar records their digest, public account addresses and decisions. No money moves.</p>
    <button type="submit" class="primary">Start on Testnet ${icon("right")}</button>
    <p class="hint">Publishes five setup transactions with free Testnet assets. Refreshing or closing the tab discards its keys.</p>
    <div role="alert" id="form-error">${issue}</div></section>
  </form><div class="after">${link("Use the local Python runner", "local")}${link("Open the reviewer page " + icon("out"), "reviewer")}</div>`;
    const f = $id("new-panel");
    f.addEventListener("input", () => {
      draft = {
        title: f.elements.namedItem("title").value,
        scope: f.scope.value,
        budgetUSD: Number(f.amount.value),
        version: Number(f.version.value),
      };
      mode = f.mode.value;
      external = f.guest.value.trim();
      $id("guest-controls").hidden = mode !== "paired";
      $id("typedTitle").textContent = draft.title;
    });
    f.addEventListener("submit", async (evt) => {
      evt.preventDefault();
      if (waiting) return;
      if (mode === "paired" && !external) {
        $id("form-error").textContent =
          "Open the reviewer tab first or enter Bea’s new public address.";
        return;
      }
      waiting = true;
      issue = "";
      progress = "Checking Testnet";
      draw();
      try {
        const r = await api.start(
          { ...draft, title: draft.title.trim(), scope: draft.scope.trim() },
          [...masks],
          mode === "paired" ? external : "",
          (msg, n) => {
            progress = `${n} / 5 · ${msg}`;
            if (page === "live") draw();
          },
          window.NS_WASM,
        );
        owner = r;
        roundNumber++;
        history = [];
        active = 0;
        if (!r.signers[1])
          pairing?.postMessage({ op: "bundle", bundle: r.bundle });
      } catch (e) {
        issue = protect(e);
      } finally {
        waiting = false;
        progress = "";
        if (page === "live") draw();
      }
    });
  }
  function channel() {
    if (!("BroadcastChannel" in window)) return;
    const id = page === "reviewer" ? location.hash.split("/")[1] : pairID;
    if (!id || !/^[a-f0-9]{24}$/.test(id)) return;
    pairing?.close();
    pairing = new BroadcastChannel("nextseat-" + id);
    pairing.onmessage = async ({ data }) => {
      if (
        page === "reviewer" &&
        data?.op === "bundle" &&
        !guest &&
        reviewer &&
        data.bundle?.packets?.[0]?.policy?.order?.[1] === reviewer.publicKey()
      ) {
        await join(data.bundle);
      } else if (
        data?.op === "address" &&
        mode === "paired" &&
        StellarSdk.StrKey.isValidEd25519PublicKey(data.address)
      ) {
        if (owner && owner.bundle.packets[0].policy.order[1] === data.address)
          pairing.postMessage({ op: "bundle", bundle: owner.bundle });
        else if (!owner && !waiting && page === "live") {
          external = data.address;
          const f = $id("new-panel");
          if (f) {
            f.guest.value = external;
            $id("paired-state").textContent =
              "Public address received. The reviewer key stays in the other tab.";
          }
        }
      } else if (data?.op === "update" && inRoom()) sync();
    };
  }
  async function join(bundle) {
    try {
      const x = reduceBundle(bundle);
      const check = await api.inspect(x);
      if (!reviewer || check.policy.order[1] !== reviewer.publicKey())
        throw Error(
          "This invitation names a different reviewer. Check Bea’s address.",
        );
      guest = {
        bundle: x,
        state: check,
        signers: [null, reviewer, null, null, null, null],
        setup: [],
      };
      active = 0;
      authError = "";
      history = [];
      if (page === "reviewer") draw();
    } catch (e) {
      authError = protect(e);
      if ($id("join-error")) $id("join-error").innerHTML = authError;
    }
  }
  function joinForm() {
    if (!reviewer) reviewer = StellarSdk.Keypair.random();
    pairing?.postMessage({ op: "address", address: reviewer.publicKey() });
    main.innerHTML = `<div class="intro">${label("Independent reviewer · Seat 02")}<h1>You hold Bea’s key.</h1><p>Keep this page open. The organizer receives a public address. Only this tab can sign for Bea.</p></div>
  <div class="lab"><section class="paper">${label("Before deployment")}<h2>Share this address</h2>${addr("Disposable Testnet account", reviewer.publicKey())}<p>Use this address in the organizer’s round setup. When paired tabs share an origin, the public address and invitation pass automatically.</p></section>
  <section class="paper output">${label("After deployment")}<h2>Read the invitation</h2><p>Waiting for your organizer tab. On another device, open the invitation file here. Check the registry address and terms before voting.</p><label class="pick">Choose public invitation<input id="join-file" type="file" accept=".json,application/json"></label><div id="join-error" role="alert">${authError}</div></section></div>`;
    $id("join-file").onchange = async (e) => {
      try {
        const file = e.target.files[0];
        if (!file) return;
        if (file.size > 64000) throw Error();
        await join(JSON.parse(await file.text()));
      } catch {
        $id("join-error").textContent =
          "Choose a NextSeat invitation under 64 KB.";
      }
    };
  }
  function panel(session) {
    const { state, bundle } = session;
    const guestOnly = session === guest,
      i = active,
      c = state.states[i],
      item = bundle.packets[i],
      ledger = state.ledger;
    const ready = c.ready && ledger >= c.ready;
    const offered = c.pending && c.deadline > ledger;
    const action = (fn, rank, name, cls = "outline", dollar = false) =>
      ctrl(
        name,
        "call",
        cls,
        `data-index="${i}" data-rev="${c.rev}" data-fn="${fn}" data-pos="${rank}" ${dollar ? 'data-alter="1"' : ""} ${waiting ? "disabled" : ""}`,
      );
    const seats = [c.rank, 1, 2]
      .map((r, j) => {
        const open = j === 0 && c.pending,
          v = voter(c, j),
          hasKey = !!session.signers[r];
        let control = "";
        if (v) control = autograph(people[r]);
        else if (c.finalized) control = "";
        else if (r === 6) control = "";
        else if (!hasKey) control = "";
        else if (open)
          control = offered
            ? action("accept", r, "Accept") +
              action("leave", r, "Decline", "text")
            : action("timeout", -1, "Expire offer");
        else control = action("approve", r, "Approve");
        if (!j && !open && hasKey && !c.finalized)
          control += action("leave", r, "Recuse", "text");
        const role =
          r === 6
            ? "No eligible substitute"
            : r === 1 && guestOnly
              ? "Your seat"
              : r === 1 && !hasKey
                ? "Signs in another tab"
                : open
                  ? "Invited to review"
                  : c.finalized && !v
                    ? "Didn’t vote"
                    : j
                      ? "Fixed reviewer"
                      : "Review seat";
        return voterLine(people[r] || "Vacant", role, control);
      })
      .join("");
    const linkRow = (entry) =>
      `<div class="logline"><span>${escape(entry.label || bundle.packets[entry.i].title)}</span><span>${entry.fn ? `${entry.rank < 0 ? "Registry" : people[entry.rank]} · ${entry.fn}${entry.extraDollar ? " (+$1)" : ""}` : "Deployment"}</span><span>${entry.tx ? explorer(entry.tx, "Ledger " + nk(entry.ledger)) : tag("Simulated · #" + entry.code, "amber")}</span></div>`;
    const controls = guestOnly
      ? ""
      : c.finalized
        ? action("record", -1, "Try a duplicate", "outline")
        : action(
            "record",
            -1,
            ready ? "Record award" : "Try to record",
            "primary",
          ) + action("record", -1, "Try with $1 added", "text", true);
    const tip = c.finalized
      ? "The registry holds the final decision."
      : c.pending
        ? offered
          ? `Offer expires at ledger ${nk(c.deadline)}.`
          : "The offer expired. Release it to rematch."
        : c.rank === 6
          ? "The seat cannot be filled under these rules."
          : ready
            ? "The review period has ended."
            : c.ready
              ? "Review until ledger " + nk(c.ready) + "."
              : "The registry requires two votes and a six-ledger wait.";
    const last = history[0],
      message =
        issue ||
        progress ||
        (last?.code
          ? `Refused in simulation · #${last.code}. ${errors[last.code] || "No transaction sent."}`
          : last
            ? `Confirmed · ${escape(bundle.packets[last.i].title)} · ledger ${nk(last.ledger)}`
            : "The panel and registry match the selected terms.");
    main.innerHTML = `<section class="live-head"><div class="sectionhead">${label(`${guestOnly ? "Reviewer" : "Live round"} · Testnet · <span id="live-ledger">${nk(ledger)}</span>`)}${ctrl(icon("reset") + " Refresh", "sync")}</div>
   <h2>${guestOnly ? "Review as Bea" : "Review panel"}</h2><p>${guestOnly ? "Check the terms before approving. Your signature comes from this tab." : session.signers[1] ? "You sign for all six reviewers. Keep this tab open to retain their keys." : "Bea signs in the reviewer tab. Other seats are controlled here."}</p>
   ${!guestOnly && !session.signers[1] ? ctrl("Save public invitation " + icon("file"), "invite", "outline") : ""}</section>
   <div class="chooser">${bundle.packets.map((g, j) => ctrl(`<span>${escape(g.title)}</span>`, "select", "choose", `aria-pressed="${j === i}" data-index="${j}"`)).join("")}</div>
   <div class="livebody"><section class="paper liveboard"><div class="sectionhead"><h2>${ballot(c)}</h2></div>
   <div class="liveset">${seats}</div></section>
   <section class="paper review current"><div class="sectionhead"><h2>${money(item.budgetUSD)}</h2>${label("Version " + item.version)}</div>
   <p>${escape(item.scope)}</p><p class="hint">${tip}</p>${controls}<div class="feedback ${waiting ? "busy" : last?.code || issue ? "caution" : ""}" role="status">${message}</div>
   ${ctrl("Inspect terms " + icon("out"), "policy")}${c.finalized ? ctrl("Download decision " + icon("file"), "decision", "outline") : ""}</section></div>
   <section class="round"><div class="sectionhead"><h2>Actions in this tab</h2>${ctrl("Export activity " + icon("file"), "export")}</div>
    ${history.map(linkRow).join("")}${session.setup.slice().reverse().map(linkRow).join("")}
    <div class="after">${explorer(bundle.panel, "Panel contract", "contract")}${explorer(bundle.registry, "Award registry", "contract")}</div></section>`;
  }

  function source() {
    return page === "reviewer" ? guest : owner;
  }
  function draw() {
    if (!inRoom()) return;
    clearTimeout(refreshTimer);
    if (source()) {
      const focused = document.activeElement;
      const prior = [...main.querySelectorAll("[data-studio]")].indexOf(
        focused,
      );
      panel(source());
      if (prior >= 0) {
        const control = [...main.querySelectorAll("[data-studio]")].find((el) =>
          ["studio", "index", "pos", "fn", "alter"].every(
            (k) => el.dataset[k] === focused.dataset[k],
          ),
        );
        control?.focus({ preventScroll: true });
      }
      refreshTimer = setTimeout(sync, 6500);
    } else if (page === "reviewer") joinForm();
    else if (waiting)
      main.innerHTML = `<section class="intro">${label("Publishing to Stellar Testnet")}<h1>Opening the round.</h1><p role="status">${progress}</p><progress aria-label="Deploying your round"></progress><p class="hint">Keep this tab open. Your temporary signing keys live only in this page.</p></section>`;
    else setup();
  }
  async function sync() {
    const s = source();
    if (!inRoom() || !s || waiting) return;
    const id = ++updateId;
    clearTimeout(refreshTimer);
    try {
      const state = await api.inspect(s.bundle);
      if (id !== updateId || s !== source()) return;
      const previous = s.state;
      s.state = state;
      const restored = issue.startsWith("Read failed");
      if (restored) issue = "";
      const changed = state.states.some((c) =>
        [c.deadline, c.ready].some(
          (at) => previous.ledger < at && state.ledger >= at,
        ),
      );
      if (!api.equal(previous.states, state.states) || changed || restored)
        draw();
      else if (inRoom() && $id("live-ledger"))
        $id("live-ledger").textContent = nk(state.ledger);
    } catch (e) {
      if (id === updateId) {
        issue = "Read failed. " + protect(e);
        draw();
      }
    } finally {
      if (id === updateId && inRoom()) {
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(sync, 6500);
      }
    }
  }
  async function call(d) {
    if (waiting || !inRoom() || !source()) return;
    const s = source(),
      n = Number(d.index);
    if (active !== n) return;
    ++updateId;
    waiting = true;
    issue = "";
    progress = "Checking the contract on Testnet…";
    draw();
    try {
      const e = await api.decide(s, n, +d.pos, d.fn, +d.rev, !!d.alter);
      history.unshift(e);
      s.state = await api.inspect(s.bundle);
      pairing?.postMessage({ op: "update" });
    } catch (err) {
      issue = protect(err);
    } finally {
      waiting = false;
      progress = "";
      if (inRoom()) draw();
    }
  }
  function statement(b, j, award) {
    const a = b.packets[j];
    return (
      `<h2>${escape(a.title)}</h2><p>${escape(a.scope)}</p><dl><dt>Requested</dt><dd>${money(a.budgetUSD)}</dd><dt>Version</dt><dd>${a.version}</dd><dt>Required votes</dt><dd>2 of 3</dd><dt>Eligibility</dt><dd>${
        people
          .slice(3)
          .filter((_, k) => a.policy.masks[j] & (1 << k))
          .join(", ") || "No alternates"
      }</dd><dt>Offer expiry</dt><dd>120 ledgers</dd><dt>Review period</dt><dd>6 ledgers</dd>${award ? `<dt>Approved by</dt><dd>${names(award)}</dd>` : ""}</dl>` +
      addr("Motion digest", api.digest(a)) +
      addr("Registry", b.registry) +
      addr("Panel", b.panel) +
      a.policy.order
        .map((key, i) =>
          addr(people[i] + " · " + (i < 3 ? "reviewer" : "alternate"), key),
        )
        .join("")
    );
  }
  function launch() {
    if (!pairID) pairID = api.hex(crypto.getRandomValues(new Uint8Array(12)));
    channel();
    draw();
  }
  document.addEventListener("click", (evt) => {
    const b = evt.target.closest("[data-studio]");
    if (!b || !inRoom()) return;
    const d = b.dataset,
      s = source();
    switch (d.studio) {
      case "sync":
        issue = "";
        sync();
        toast("Checking Testnet…");
        break;
      case "select":
        active = +d.index;
        draw();
        break;
      case "invite":
        save(s.bundle, "nextseat-invitation");
        break;
      case "export":
        save(
          {
            bundle: s.bundle,
            activity: history,
            setup: s.setup,
            observed: s.state,
          },
          "nextseat-browser-run",
        );
        break;
      case "policy":
        show("Vote terms", statement(s.bundle, active, s.state.awards[active]));
        break;
      case "call":
        call(d);
        break;
      case "decision":
        save(
          {
            schema: "nextseat/decision-2",
            bundle: s.bundle,
            index: active,
            award: s.state.awards[active],
          },
          "nextseat-decision",
        );
        break;
    }
  });
  return { launch, api, escape, statement, usd };
})();
