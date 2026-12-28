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
    3: "The seat changed. Check who holds it before trying again.",
    4: "Choose the reviewer who now holds this seat.",
    6: "The offer expired. Close it to look for another reviewer.",
    7: "The reviewer still has time to accept or decline.",
    8: "The replacement must accept the seat first.",
    9: "The seat is empty. A replacement must join before you can record the decision.",
    10: "The terms changed. Record the amount the reviewers approved.",
    11: "This reviewer’s approval already counts.",
    12: "Two reviewers must approve this grant.",
    13: "Wait until the review period ends, then record the decision.",
    14: "This decision is final.",
    15: "This decision is already on record. Download it to keep a copy.",
  };
  const money = (n) => usd(n) + " USD";
  const ctrl = (txt, act, cls = "text", attrs = "") =>
    button(txt, `data-studio="${act}" ${attrs}`, cls);
  const $id = (s) => document.getElementById(s);
  const protect = (msg) =>
    msg instanceof Error && msg.message
      ? escape(msg.message).slice(0, 250)
      : "Testnet didn’t respond. Check the latest votes before you try again.";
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
    main.innerHTML = `<section class="deskhead"><div>${label("Run a review · Stellar Testnet")}<h1>Try your own grant review.</h1><p>Play the reviewers on a fictional panel inspired by the Stellar Community Fund. Vote yes as Ari and Bea. Then have Ari step aside and check whose vote still counts. No real money moves.</p></div>${link("Check a grant " + icon("right"), "terms", "outline")}</section>
  <form class="lab new-panel" id="new-panel">
    <section class="paper brief"><div class="sectionhead"><h2>Grant proposal</h2></div>
    ${input("title", "Proposal title", draft.title, 60, 'autocomplete="off"')}
    <label>What will the grant fund?<textarea maxlength="260" name="scope" rows="3" required>${escape(draft.scope)}</textarea></label>
    <div class="amounts">${input("amount", "Budget in USD", draft.budgetUSD, 9, 'type="number" min="1" max="999999999" step="1"')}${input("version", "Version", draft.version, 3, 'type="number" min="1" max="999"')}</div>
    <div class="enroll"><span>Who can step in?</span>${link("Choose replacements " + icon("right"), "matches")}</div>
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
    <section class="paper output operator"><h2>Who will vote?</h2><p>Two of three reviewers must approve. Then wait six Stellar updates, called ledgers, before recording the decision.</p>
    <div class="option"><label><input type="radio" name="mode" value="solo" ${mode === "solo" ? "checked" : ""}><span><strong>Play all six roles</strong><small>Vote as each reviewer and replacement in this tab.</small></span></label>
    <label><input type="radio" name="mode" value="paired" ${mode === "paired" ? "checked" : ""}><span><strong>Let Bea vote separately</strong><small>Only Bea’s tab or device can sign her vote.</small></span></label></div>
    <div id="guest-controls" ${mode === "solo" ? "hidden" : ""}>
    <a href="#reviewer/${pairID}" target="_blank" rel="noopener" class="text">Open reviewer tab ${icon("out")}</a>
    <label>Bea’s public address<input maxlength="56" autocomplete="off" spellcheck="false" placeholder="G…" name="guest" value="${escape(external)}"></label>
    <p class="hint" id="paired-state">${external ? "Address received. Keep both tabs open." : "Open the reviewer tab to fill in Bea’s address. For another device, open the reviewer page there and paste its public address here."}</p></div>
    <p class="notice">Use sample data. Downloaded files include the proposal. Stellar publicly records a fingerprint of its terms, the account addresses and the votes.</p>
    <button type="submit" class="primary">Start on Testnet ${icon("right")}</button>
    <p class="hint">Five setup transactions use free test tokens. No grant money moves. Keep this tab open. Reloading erases its signing keys.</p>
    <div role="alert" id="form-error">${issue}</div></section>
  </form><div class="after">${link("Run the original demo with Python", "local")}${link("Open the reviewer page " + icon("out"), "reviewer")}</div>`;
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
          "Open the reviewer tab or paste Bea’s public address to continue.";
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
          (msg) => {
            progress = msg;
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
              "Bea’s address is ready. Keep both tabs open so Bea can vote.";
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
          "This invitation uses a different address for Bea. Open it in the tab that supplied the address.",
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
    main.innerHTML = `<div class="intro">${label("Stellar Testnet · Reviewer 2")}<h1>You’re voting as Bea.</h1><p>Only this tab can sign Bea’s vote. Keep it open. Reloading erases your key.</p></div>
  <div class="lab"><section class="paper">${label("Before voting starts")}<h2>Share your public address</h2>${addr("Bea’s public address", reviewer.publicKey())}<p>If the organizer opened this tab, we’ll send the address automatically. On another device, copy it to the organizer’s setup form.</p></section>
  <section class="paper output">${label("Once the review starts")}<h2>Join the review</h2><p>Paired tabs join automatically. On another device, open the organizer’s invitation file here. Confirm the registry address and grant terms before voting.</p><label class="pick">Open invitation<input id="join-file" type="file" accept=".json,application/json"></label><div id="join-error" role="alert">${authError}</div></section></div>`;
    $id("join-file").onchange = async (e) => {
      try {
        const file = e.target.files[0];
        if (!file) return;
        if (file.size > 64000) throw Error();
        await join(JSON.parse(await file.text()));
      } catch {
        $id("join-error").textContent =
          "Choose the organizer’s NextSeat invitation file, up to 64 KB.";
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
            ? action("accept", r, "Accept seat") +
              action("leave", r, "Decline", "text")
            : action("timeout", -1, "Close expired offer");
        else control = action("approve", r, "Approve");
        if (!j && !open && hasKey && !c.finalized)
          control += action("leave", r, "Step aside", "text");
        const role =
          r === 6
            ? "No replacement available"
            : c.finalized
              ? v
                ? "Approved"
                : "Didn’t vote"
              : r === 1 && guestOnly
                ? "Your seat"
                : r === 1 && !hasKey
                  ? "Votes in the other tab"
                  : open
                    ? offered
                      ? "Seat offered"
                      : "Offer expired"
                    : j
                      ? "Stays on the panel"
                      : "Can step aside";
        return voterLine(people[r] || "Vacant", role, control);
      })
      .join("");
    const actionLabel = {
      approve: "Approve",
      leave: "Step aside or decline",
      accept: "Accept seat",
      timeout: "Close offer",
      record: "Record decision",
    };
    const linkRow = (entry) =>
      `<div class="logline"><span>${escape(entry.label || bundle.packets[entry.i].title)}</span><span>${entry.fn ? `${entry.rank < 0 ? "Organizer" : people[entry.rank]} · ${actionLabel[entry.fn]}${entry.extraDollar ? " (+$1)" : ""}` : "Setup"}</span><span>${entry.tx ? explorer(entry.tx, "Ledger " + nk(entry.ledger)) : tag("Simulation · #" + entry.code, "amber")}</span></div>`;
    const controls = guestOnly
      ? ""
      : c.finalized
        ? action("record", -1, "Try recording again", "outline")
        : action(
            "record",
            -1,
            ready ? "Record decision" : "Try to record",
            "primary",
          ) + action("record", -1, "Test a $1 increase", "text", true);
    const tip = c.finalized
      ? "The registry saved this decision. A second request can’t replace it."
      : c.pending
        ? offered
          ? `${people[c.rank]} has until ledger ${nk(c.deadline)} to accept. Taking the seat adds no vote.`
          : "The offer expired. The organizer can close it to check for another replacement."
        : c.rank === 6
          ? "No eligible replacement is available. This grant must wait."
          : ready
            ? guestOnly
              ? "The organizer can record this decision now."
              : "Record the decision now, or test whether the registry accepts a $1 increase."
            : c.ready
              ? "The organizer can record this decision at ledger " +
                nk(c.ready) +
                "."
              : "Two approvals start a six-ledger wait. The registry rejects early requests.";
    const last = history[0],
      message =
        issue ||
        progress ||
        (last?.code
          ? `Testnet refused this in simulation (#${last.code}). ${errors[last.code] || "Check the grant terms."} No transaction was sent.`
          : last
            ? `Confirmed · ${escape(bundle.packets[last.i].title)} · ledger ${nk(last.ledger)}`
            : "The grant terms and reviewers match the public record.");
    main.innerHTML = `<section class="live-head"><div class="sectionhead">${label(`${guestOnly ? "Reviewer" : "Run a review"} · Testnet ledger <span id="live-ledger">${nk(ledger)}</span>`)}${ctrl(icon("reset") + " Check for updates", "sync")}</div>
   <h2>${guestOnly ? "Vote as Bea" : "Choose a grant"}</h2><p>${guestOnly ? "Check the terms, then select Approve to sign Bea’s vote for this grant only." : session.signers[1] ? "You control all six roles. Select Approve to sign a vote. If a reviewer steps aside, only their vote on this grant disappears." : "Bea votes in the other tab. You control the other five roles. If a reviewer steps aside, only their vote on this grant disappears."}</p>
   ${!guestOnly && !session.signers[1] ? ctrl("Download invitation " + icon("file"), "invite", "outline") : ""}</section>
   <div class="chooser">${bundle.packets.map((g, j) => ctrl(`<span>${escape(g.title)}</span>`, "select", "choose", `aria-pressed="${j === i}" data-index="${j}"`)).join("")}</div>
   <div class="livebody"><section class="paper liveboard"><div class="sectionhead"><h2>${ballot(c)}</h2></div>
   <div class="liveset">${seats}</div></section>
   <section class="paper review current"><div class="sectionhead"><h2>${money(item.budgetUSD)}</h2>${label("Version " + item.version)}</div>
   <p>${escape(item.scope)}</p><p class="hint">${tip}</p>${controls}<div class="feedback ${waiting ? "busy" : last?.code || issue ? "caution" : ""}" role="status">${message}</div>
   ${ctrl("Review grant terms " + icon("out"), "policy")}${c.finalized ? ctrl("Download decision " + icon("file"), "decision", "outline") : ""}</section></div>
   <section class="round"><div class="sectionhead"><h2>Actions in this tab</h2>${ctrl("Download activity " + icon("file"), "export")}</div>
    ${history.map(linkRow).join("")}${session.setup.slice().reverse().map(linkRow).join("")}
    <div class="after">${explorer(bundle.panel, "Panel contract", "contract")}${explorer(bundle.registry, "Decision registry", "contract")}</div></section>`;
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
      main.innerHTML = `<section class="intro">${label("Stellar Testnet")}<h1>Setting up your review</h1><p role="status">${progress}</p><progress aria-label="Setting up your review"></progress><p class="hint">Keep this tab open. Reloading deletes the keys you need to vote.</p></section>`;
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
      const restored = issue.startsWith("Couldn’t update the votes");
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
        issue = "Couldn’t update the votes. " + protect(e);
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
    progress = "Checking your action on Testnet…";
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
      `<h2>${escape(a.title)}</h2><p>${escape(a.scope)}</p><dl><dt>Budget</dt><dd>${money(a.budgetUSD)}</dd><dt>Version</dt><dd>${a.version}</dd><dt>Approvals needed</dt><dd>2 of 3</dd><dt>Who can step in</dt><dd>${
        people
          .slice(3)
          .filter((_, k) => a.policy.masks[j] & (1 << k))
          .join(", ") || "No replacements"
      }</dd><dt>Time to accept</dt><dd>120 ledgers</dd><dt>Wait after approval</dt><dd>6 ledgers</dd>${award ? `<dt>Approved by</dt><dd>${names(award)}</dd>` : ""}</dl>` +
      addr("Proposal fingerprint (SHA-256)", api.digest(a)) +
      addr("Registry address", b.registry) +
      addr("Panel address", b.panel) +
      a.policy.order
        .map((key, i) =>
          addr(people[i] + " · " + (i < 3 ? "reviewer" : "replacement"), key),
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
        show(
          "Grant terms",
          statement(s.bundle, active, s.state.awards[active]),
        );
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
