"use strict";
// A signing session stays in memory. An optional encrypted copy survives
// reloads in the organizer's tab. No key is included in a decision or invitation.
const committee = (() => {
  const { api, title, stateLink } = experience,
    { escape: esc, usd } = studio;
  const names = api.names,
    ids = (bits) => names.filter((_, i) => bits & (1 << i));
  const field = (name, caption, type, value, attrs = "") =>
    `<label>${caption}<input required type="${type}" name="${name}" value="${esc(value)}" ${attrs}></label>`;
  const btn = (s, k, i = -1, css = "outline") =>
    button(s, `data-committee="${k}" data-person="${i}"`, css);
  const err = (e) =>
    e instanceof SyntaxError
      ? "Choose a valid NextSeat file."
      : e.message || "Check your connection and retry.";
  let owner,
    guest,
    guestKey,
    busy = false,
    status = "",
    ticker,
    draft = { ...api.defaultForm },
    tempAddress = "",
    started = false;
  const here = () => page === "live" || page === "delegate",
    current = () => (page === "delegate" ? guest : owner);
  const slot = "ns-tab-3";
  function readVault() {
    try {
      return sessionStorage.getItem(slot);
    } catch {
      return null;
    }
  }
  async function vaultKey(password, salt) {
    const input = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(password),
      "PBKDF2",
      false,
      ["deriveKey"],
    );
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600000 },
      input,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  }
  async function remember(s, password) {
    const salt = crypto.getRandomValues(new Uint8Array(16)),
      iv = crypto.getRandomValues(new Uint8Array(12));
    const data = new TextEncoder().encode(
      JSON.stringify({
        bundle: s.bundle,
        events: s.events,
        keys: [s.admin, s.bank, ...s.signers].map((k) =>
          k ? k.secret() : null,
        ),
      }),
    );
    const box = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      await vaultKey(password, salt),
      data,
    );
    sessionStorage.setItem(
      slot,
      JSON.stringify({
        iv: [...iv],
        salt: [...salt],
        cipher: [...new Uint8Array(box)],
      }),
    );
  }
  async function unlock(password) {
    const { salt, iv, cipher } = JSON.parse(readVault());
    const buf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: new Uint8Array(iv) },
      await vaultKey(password, new Uint8Array(salt)),
      new Uint8Array(cipher),
    );
    const { bundle, keys, events } = JSON.parse(new TextDecoder().decode(buf));
    const [admin, bank, ...signers] = keys.map((x) =>
      x ? StellarSdk.Keypair.fromSecret(x) : null,
    );
    const state = await api.inspect(bundle, bundle.sponsor);
    if (
      bank.publicKey() !== bundle.packet.sponsor ||
      signers.some((k, i) => k && k.publicKey() !== bundle.packet.order[i])
    )
      throw Error("Different signing accounts.");
    owner = { bundle, admin, bank, signers, state, events };
    status =
      "Review restored. Votes are current on Stellar. The saved activity log covers setup only.";
  }
  const banner = () =>
    `<p class="result" id="c-status" role="status">${esc(status)}</p>`;
  function setup() {
    if (readVault()) {
      main.innerHTML =
        title(
          "Resume your review.",
          "This tab holds a password-protected copy of your temporary Testnet accounts. Unlock it to load the latest votes from Stellar.",
        ) +
        `<section class="spread"><form class="edit-grant" id="unlock-round"><label>Review password<input type="password" required autocomplete="off"></label><button class="primary">Resume review</button>${banner()}</form><div><h2>Start over</h2><p>Forgetting this review removes this tab’s saved signing access. The public transactions remain on Stellar.</p>${btn("Forget this review", "forget")}</div></section>`;
      $("#unlock-round").onsubmit = async (e) => {
        e.preventDefault();
        if (busy) return;
        const pw = e.target.querySelector("input").value;
        busy = true;
        try {
          await unlock(pw);
        } catch (e) {
          status =
            e.name === "OperationError"
              ? "That password didn’t unlock the review."
              : err(e);
        } finally {
          busy = false;
          if (page === "live") render();
        }
      };
      return;
    }
    if (location.hash === "#live/sample") {
      draft = {
        ...api.defaultForm,
        size: 2,
        threshold: 2,
        title: "Escrow milestone (sample)",
        scope: "Deploy and document a test escrow contract on Stellar Testnet.",
        budgetUSD: 30000,
      };
      status =
        "Hypothetical exercise with a published budget. You can edit every field.";
    }
    if (location.hash === "#live/two") {
      draft.size = 2;
      draft.threshold = 2;
    }
    main.innerHTML =
      title(
        "Run your own review.",
        "Use fictional details. Vote as the panel, try a conflict and let the sponsor check the decision on Stellar Testnet.",
      ) +
      `
 <form id="create-round" class="spread edit-grant setup-grant">
 <section><h2>What needs funding?</h2>
 ${field("title", "Project", "text", draft.title, 'maxlength="60"')}
 <label>What will the team deliver?<textarea name="scope" rows="3" required maxlength="260">${esc(draft.scope)}</textarea></label>
 <div class="pair-fields">${field("budgetUSD", "Budget in dollars", "number", draft.budgetUSD, 'min="1" max="999999999"')}${field("version", "Version", "number", draft.version, 'min="1" max="999"')}</div>
 <p>The budget describes the proposal. The sponsor can send one valueless test XLM to a temporary account. No dollars change hands.</p>
 <details><summary>Let Bea sign on a different device</summary>
 <p>Open the reviewer page in a new tab or on another device. Copy its public address here. After setup, download the invitation for that device.</p>
 <a href="#delegate" target="_blank" rel="noopener" class="outside">Open reviewer page ${icon("out")}</a>
 <label>Bea’s public address<input name="guest" placeholder="G…" value="${esc(tempAddress)}" maxlength="56" autocomplete="off"></label></details></section>
 <section class="ticket"><h2>Who decides?</h2>
 <label>Reviewers<select name="size"><option value="3">Ari, Bea and Cam</option><option value="2">Ari and Bea</option></select></label>
 <label>Approvals required<select name="threshold"><option value="1">One yes vote</option><option value="2">Two yes votes</option><option value="3">Three yes votes</option></select></label>
 <fieldset><legend>Available backups in order</legend>${names
   .slice(3)
   .map(
     (n, i) =>
       `<label><input type="checkbox" name="backup" value="${1 << i}" ${draft.mask & (1 << i) ? "checked" : ""}> ${n}</label>`,
   )
   .join("")}</fieldset>
 <p id="panel-note"></p>
 <details><summary>Protect this review against reloads</summary><p>Set an optional password to encrypt temporary keys in this tab until it closes. Leave blank to keep them in memory only. Use a new password.</p>
 <label>Review password<input name="vault" type="password" minlength="12" autocomplete="new-password" placeholder="At least 12 characters"></label></details>
 <button class="primary" type="submit">Start on Testnet ${icon("right")}</button>
 <p>Five setup transactions use free test tokens. Public records include addresses, votes and a fingerprint of the proposal. Keep this tab open.</p>${banner()}</section></form>
 <div class="refs">${link("Run a three-grant round instead", "batch")}${link("Compare review methods", "compare")}</div>`;
    const f = $("#create-round");
    f.elements.namedItem("size").value = draft.size;
    f.threshold.value = draft.threshold;
    function capture() {
      const data = new FormData(f),
        size = +data.get("size");
      f.threshold.options[2].disabled = size === 2;
      if (+f.threshold.value > size) f.threshold.value = size;
      tempAddress = data.get("guest").trim();
      draft = {
        title: data.get("title").trim(),
        scope: data.get("scope").trim(),
        version: +data.get("version"),
        budgetUSD: +data.get("budgetUSD"),
        size,
        threshold: +f.threshold.value,
        mask: data.getAll("backup").reduce((a, x) => a | +x, 0),
      };
      $("#panel-note").textContent = !draft.mask
        ? "No backups selected. Any vacancy will block a decision."
        : size === 2
          ? "A two-person panel models the review stage only. There’s no official Fund vote."
          : "Any reviewer can step aside. Each backup can take one seat.";
    }
    f.oninput = capture;
    capture();
    f.onsubmit = async (e) => {
      e.preventDefault();
      if (busy) return;
      capture();
      const password = f.vault.value;
      busy = true;
      started = true;
      status = "Preparing Stellar Testnet…";
      render();
      try {
        owner = await api.start(
          draft,
          (t) => {
            status = t;
            if (page === "live" && $("#c-status"))
              $("#c-status").textContent = t;
          },
          tempAddress,
        );
        status =
          "Ready. Try voting, then have a reviewer step aside before recording the decision.";
        if (password) {
          try {
            await remember(owner, password);
            status += " This tab can now resume after a reload.";
          } catch {
            status += " Could not save a recovery copy. Keep this tab open.";
          }
        }
      } catch (e) {
        status = err(e);
      } finally {
        busy = false;
        started = false;
        if (page === "live") render();
      }
    };
  }
  function invite() {
    if (!guestKey) guestKey = StellarSdk.Keypair.random();
    main.innerHTML =
      title(
        "Vote separately as Bea.",
        "Copy this temporary public address to the organizer. Leave this tab open. Only this tab can sign for Bea.",
      ) +
      `<section class="spread"><div>${addr("Bea’s public address", guestKey.publicKey())}<p>After setup, obtain the invitation and confirm the sponsor address separately with the organizer.</p></div><form class="edit-grant" id="join-review"><label>Sponsor contract address<input name="pin" required maxlength="56" autocomplete="off"></label><label>Invitation file<input name="file" type="file" required accept=".json,application/json"></label><button class="primary">Open invitation</button>${banner()}</form></section>`;
    $("#join-review").onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      if (busy) return;
      busy = true;
      try {
        const file = f.file.files[0];
        if (file.size > 64000) throw Error("Select a smaller invitation file.");
        const { bundle } = JSON.parse(await file.text());
        const state = await api.inspect(bundle, f.pin.value.trim());
        if (state.order[1] !== guestKey.publicKey())
          throw Error("The organizer used a different reviewer address.");
        guest = { bundle, signers: [null, guestKey], state, events: [] };
        status = "Check the proposal before voting.";
      } catch (e) {
        status = err(e);
      } finally {
        busy = false;
        if (page === "delegate") render();
      }
    };
  }
  function member(s, i) {
    const x = s.state,
      bit = 1 << i,
      active = x.active & bit,
      offer = x.pending & bit,
      departed = x.excluded & bit;
    if (!active && !offer && !departed) return "";
    const vote = x.votes & bit ? "Yes" : x.no & bit ? "No" : "Hasn’t voted";
    const can = !busy && !x.result && s.signers[i];
    const desc = departed ? "Left the review" : offer ? "Invited" : vote;
    const controls =
      can && (active || offer)
        ? offer
          ? btn("Accept seat", "accept", i, "primary") +
            btn("Decline", "leave", i)
          : ((x.no | x.votes) & bit
              ? ""
              : btn("Vote yes", "approve", i, "primary") +
                btn("Vote no", "reject", i)) +
            btn("Step aside", "leave", i, "text")
        : "";
    return `<li class="voter ${departed ? "departed" : ""}"><div><h3>${names[i]}</h3><p>${desc}${!departed && !s.signers[i] && i === 1 ? " · separate device" : ""}</p></div><div class="refs">${controls}</div></li>`;
  }
  function draw() {
    const s = current(),
      x = s.state,
      p = s.bundle.packet,
      form = p.form,
      need = form.threshold;
    const count = ids(x.votes).length,
      short = ids(x.active).length < form.size;
    const result =
      x.result === 1
        ? "Approved"
        : x.result === 2
          ? "Rejected"
          : short
            ? "Seat open"
            : x.ready
              ? "Review period"
              : "Voting open";
    const outcome = count >= need ? "approve" : "reject";
    const prompt = x.result
      ? x.paid
        ? "The sponsor sent 1 test XLM. The decision is final."
        : x.result === 1
          ? "The sponsor can now check the original proposal and send 1 test XLM."
          : "A rejected proposal cannot receive a payment."
      : x.pending
        ? "Waiting for " +
          ids(x.pending).join(" and ") +
          ". Accepting does not cast a vote."
        : short
          ? "No eligible backup remains for at least one vacancy. This grant cannot be finalized."
          : x.ready
            ? `The panel voted to ${outcome}. ${x.ledger < x.ready ? "Reviewers can still report a conflict. " + (x.ready - x.ledger) + " Stellar ledgers until the decision can be recorded." : "You can record the decision now."}`
            : "A reviewer who steps aside loses only their own vote.";
    const control =
      s === owner && !busy
        ? !x.result
          ? (x.pending && x.ledger >= x.deadline
              ? btn("Close expired offers", "timeout")
              : "") +
            (x.ready && x.ledger >= x.ready
              ? btn("Record decision", "seal", -1, "primary")
              : "")
          : x.result === 1 && !x.paid
            ? btn("Send 1 test XLM", "release", -1, "primary")
            : ""
        : "";
    const list = s.events
      .slice()
      .reverse()
      .map(
        (e) =>
          `<li><span>${e.rank >= 0 ? names[e.rank] + " · " : ""}${esc(e.label)}</span>${e.tx ? explorer(e.tx, "Ledger " + nk(e.ledger)) : "Simulation · " + e.code}</li>`,
      )
      .join("");
    main.innerHTML =
      title(
        esc(form.title),
        esc(form.scope) +
          " Version " +
          form.version +
          " · " +
          studio.usd(form.budgetUSD) +
          " proposed budget.",
      ) +
      `
 <section class="spread active-review"><div><div class="sectionhead"><h2>${result}</h2>${btn("Refresh votes", "sync", -1, "text")}</div>
 <ul class="voters">${names.map((_, i) => member(s, i)).join("")}</ul>
 ${s === owner && !s.signers[1] ? btn("Download invitation", "invite") : ""}</div>
 <div class="ticket"><h3>${count} yes ${count === 1 ? "vote" : "votes"}. ${need} required.</h3><p>${prompt}</p>${banner()}
 <div class="refs">${control}${!busy ? btn("Test a $1 increase", "plus") : ""}${x.paid && !busy ? btn("Test a second payment", "duplicate") : ""}${x.result ? btn("Download decision", "receipt") : ""}</div>
 ${addr("Sponsor contract", s.bundle.sponsor)}
 ${link("Verify a file", "verify")}</div></section>
 <details class="evidence-list" ${s.eventsOpen ? "open" : ""}><summary>Review activity and Stellar contracts</summary>${stateLink(s.bundle)}<ol class="trail">${list}</ol>${btn("Download activity", "history")}</details>
 ${s === owner ? btn("End this session", "end", -1, "text") : ""}`;
    $(".evidence-list").ontoggle = (e) => (s.eventsOpen = e.target.open);
    if (!x.result && !busy) ticker = setTimeout(() => sync(s), 6200);
  }
  async function sync(s) {
    if (!here() || s !== current() || busy) return;
    const old = s.state;
    try {
      const x = await api.inspect(s.bundle, s.bundle.sponsor);
      if (!here() || s !== current() || busy || s.state !== old) return;
      s.state = x;
      if (
        old.rev !== x.rev ||
        x.no !== old.no ||
        x.votes !== old.votes ||
        x.result !== old.result ||
        x.paid !== old.paid ||
        old.ready ||
        (x.pending && x.ledger >= x.deadline)
      )
        return render();
    } catch {
      if (here() && s === current() && !busy && $("#c-status"))
        $("#c-status").textContent =
          "Waiting for Stellar. Showing the last known votes.";
    }
    if (here() && s === current() && !busy) {
      clearTimeout(ticker);
      ticker = setTimeout(() => sync(s), 6200);
    }
  }
  function render() {
    clearTimeout(ticker);
    if (!here()) return;
    if (current()) return draw();
    if (page === "delegate") return invite();
    if (started) {
      main.innerHTML =
        title(
          "Setting up your review.",
          "Keep the tab open while Stellar creates the accounts and contracts.",
        ) +
        `<section class="ticket">${banner()}<progress aria-label="Creating the review"></progress></section>`;
      return;
    }
    setup();
  }
  document.addEventListener("click", async (evt) => {
    const b = evt.target.closest("[data-committee]");
    if (!b || busy || !here()) return;
    evt.preventDefault();
    const k = b.dataset.committee,
      rank = +b.dataset.person,
      s = current();
    if (k === "end" || k === "forget")
      return show(
        "End session",
        "<h2>Forget this review?</h2><p>Download any decisions first. This removes this tab’s temporary keys and recovery copy. Stellar keeps the published records.</p>" +
          btn("Forget and start over", "clear"),
      );
    if (k === "clear") {
      drawer.close();
      try {
        sessionStorage.removeItem(slot);
      } catch {}
      owner = null;
      tempAddress = "";
      status = "";
      render();
      return;
    }
    if (!s) return;
    if (k === "receipt") return save(api.receipt(s), "nextseat-decision");
    if (k === "invite")
      return save({ bundle: s.bundle }, "nextseat-invitation");
    if (k === "history")
      return save({ bundle: s.bundle, events: s.events }, "nextseat-activity");
    busy = true;
    status =
      k === "sync"
        ? "Refreshing…"
        : k === "plus" || k === "duplicate"
          ? "Asking Stellar to simulate the request…"
          : "Waiting for Stellar to confirm…";
    render();
    try {
      if (k === "sync") {
        s.state = await api.inspect(s.bundle, s.bundle.sponsor);
        status = "Current at ledger " + nk(s.state.ledger) + ".";
      } else if (k === "plus" || k === "duplicate") {
        const form = { ...s.bundle.packet.form };
        if (k === "plus") form.budgetUSD++;
        const r = await api.simulate(s.bundle, form, s.bundle.sponsor);
        s.events.push({
          ...r,
          label: k === "plus" ? "Extra dollar" : "Duplicate",
        });
        status =
          {
            10: "The sponsor refused the extra dollar. Votes cover only the original proposal.",
            15: "The sponsor refused a second payment.",
            12: "The panel has not approved the grant.",
          }[r.code] || "The simulation returned code " + r.code + ".";
        status += " No transaction sent.";
      } else {
        const r = await api.act(s, k, rank);
        status = r.code
          ? {
              3: "Votes changed. Refresh the panel.",
              6: "Offer expired. Close it to invite another backup.",
              12: "The panel has not approved this grant.",
              13: "Wait for the review period to finish.",
              15: "The sponsor has already paid.",
            }[r.code] || "Stellar refused the action. Code " + r.code + "."
          : "Confirmed on Stellar at ledger " + nk(r.ledger) + ".";
      }
    } catch (e) {
      status = err(e) + " Refresh votes before trying again.";
    } finally {
      busy = false;
      if (here()) render();
    }
  });
  window.addEventListener("beforeunload", (e) => {
    if (
      started ||
      busy ||
      (owner &&
        (!owner.state.result ||
          (owner.state.result === 1 && !owner.state.paid)) &&
        !readVault()) ||
      (guest && !guest.state.result)
    ) {
      e.preventDefault();
      e.returnValue = true;
    }
  });
  return { render };
})();
