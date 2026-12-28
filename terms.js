"use strict";
const documentsDesk = (function () {
  const { api, escape, usd, statement } = studio;
  const award = window.NS_AWARD,
    q = award.proof;
  const e = q.steps.find((e) => e.id === "record-archive"),
    alter = q.steps.find((e) => e.id === "altered-budget");
  const original = q.packets[0];
  const source = "https://github.com/Prodiggyy/NextSeat";
  const external = (href, text) =>
    `<a class="outside" href="${href}" target="_blank" rel="noopener noreferrer">${text} ${icon("out")}</a>`;
  const btn = (txt, act, cls = "text") =>
    button(txt, `data-document="${act}"`, cls);
  const capsule = () =>
    `<section class="highlight"><div><span class="label">Check a grant · Separate review</span><h2>Would the votes still count at $12,501?</h2><p>In this review, only one grant needed a replacement, so Dee took Ari’s place. Dee and Bea approved $12,500. Try adding one dollar and see if the amount still matches their votes.</p></div>${link("Check the grant amount " + icon("right"), "terms", "primary")}</section>`;
  const research = () =>
    `<section class="field"><div>${label("A real grant committee")}<h2>A reviewer can step aside on just one grant.</h2></div><div><p>At a Zcash Community Grants meeting on July 6, 2026, one reviewer commented on ten proposals. When the committee considered a project called Zaino, that reviewer stayed out of the discussion and the vote. The other reviewers approved it.</p><p>That’s why NextSeat tracks who can vote on each grant separately. We studied the public meeting notes. The committee did not use NextSeat.</p><div class="refs">${external("https://forum.zcashcommunity.com/t/zcash-community-grants-zcg-meeting-minutes-7-6-2026/56577", "Read the meeting notes")}${external(source + "/blob/main/research/grants.md", "See what we tested")}</div></div></section>`;
  function testing() {
    main.innerHTML = `<section class="deskhead"><div>${label("Check a grant · Separate review")}<h1>Can you add $1 without a new vote?</h1>
  <p>Dee and Bea approved $12,500 for Civic Archive. Select <strong>Add $1</strong>, then <strong>Check on Stellar</strong>. You’ll see why the same votes can’t approve $12,501.</p></div>${link("Run a review " + icon("right"), "live", "outline")}</section>
  <div class="lab terms"><form class="paper brief" id="term-form">
  <div class="sectionhead"><h2>Edit a copy</h2>${btn("Reset " + icon("reset"), "reset")}</div>
  <div class="amounts"><label>Budget in USD<input type="number" name="amount" value="12500" min="1" max="999999999" required></label>
  <label>Proposal version<input type="number" name="version" value="1" min="1" max="999" required></label></div>
  <label>What will the grant fund?<textarea rows="3" name="scope" maxlength="260" required>${escape(original.scope)}</textarea></label>
  <div class="refs">${btn("Add $1 " + icon("right"), "plus", "outline")}${btn("Try 100 records", "scope", "outline")}</div>
  <p id="edit-summary" role="status"></p><p class="hint">You’re editing a copy. Nothing you type changes the original grant or leaves your device.</p></form>
  <section class="paper output verdict"><div class="sectionhead">${label("Civic Archive · Original decision")}${btn(icon("file") + " View terms", "details")}</div>
  <h2>${usd(original.budgetUSD)} <small>USD</small></h2><p>${escape(original.scope)}</p>
  <dl><dt>Approved by</dt><dd>${names(q.awards[0])}</dd><dt>Recorded in</dt><dd>${explorer(e.tx, "Ledger " + nk(e.ledger))}</dd></dl>
  <div id="terms-result" role="status"></div>${btn("Check on Stellar " + icon("right"), "compare", "primary")}</section></div>
  <section class="field proofstory"><div>${label("What happened on Stellar")}<h2>Why did $12,501 fail?</h2></div><div><p>This was a separate review from the three-grant demo. Only one grant needed a new reviewer, so Dee replaced Ari. We tried to record $12,501 using the votes for $12,500. Stellar’s test network checked the amount before submission and found that it had changed. It blocked the attempt, so no transaction was sent.</p><p>When we tried the original $12,500, Stellar recorded the decision. A different amount would need a new approval. No money moved.</p>
  <div class="refs">${btn("Download review records " + icon("file"), "download", "outline")}${external(source + "/blob/main/verify/PACKET.md", "How to verify the records")}</div>
  <div class="refs">${btn("See all 13 actions " + icon("right"), "history")}</div></div></section>
  <section class="compare-file paper"><h2>Check a file from your own review</h2><p>In <strong>Run a review</strong>, select <strong>Review grant terms</strong> and copy the registry address. Paste it here, then choose the file you saved with <strong>Download decision</strong>. NextSeat compares the file on your device with the decision on Stellar.</p>
  <label>Registry address from the review<input id="registry-pin" autocomplete="off" placeholder="C…" maxlength="56" spellcheck="false"></label><label class="pick">Choose the decision file<input type="file" id="typed-receipt" accept=".json,application/json"></label><div id="decision-result" role="status"></div></section>`;
    const form = $id("term-form");
    form.onsubmit = (evt) => evt.preventDefault();
    form.oninput = () => compare(false);
    $id("typed-receipt").onchange = checkDecision;
    compare(false);
  }
  const $id = (id) => document.getElementById(id);
  let generation = 0;
  async function checkDecision(evt) {
    const file = evt.target.files[0],
      pin = $id("registry-pin").value.trim(),
      out = $id("decision-result");
    if (!file) return;
    out.className = "readback";
    try {
      if (!StellarSdk.StrKey.isValidContract(pin))
        throw Error(
          "Paste the registry address first. It starts with C. Then choose your decision file again.",
        );
      if (file.size > 64000)
        throw Error(
          "This file is too large. Choose a decision file under 64 KB.",
        );
      const d = JSON.parse(await file.text());
      if (pin !== d?.bundle?.registry)
        throw Error(
          "The address and file belong to different reviews. Check the registry address and choose the file from the same review.",
        );
      if (d?.schema !== "nextseat/decision-2" || ![0, 1, 2].includes(d.index))
        throw Error(
          "Choose the JSON file saved with Download decision. An activity log or demo receipt won’t work here.",
        );
      out.textContent = "Looking up the decision on Stellar…";
      const s = await api.inspect(d.bundle);
      if (!s.awards[d.index] || !api.equal(d.award, s.awards[d.index]))
        throw Error(
          "This file differs from the recorded decision. Download a fresh copy from the original review.",
        );
      const item = d.bundle.packets[d.index];
      out.textContent =
        "This decision matches Stellar’s record at test ledger " +
        nk(s.ledger) +
        " · " +
        item.title +
        " · " +
        usd(item.budgetUSD) +
        " · version " +
        item.version +
        " · " +
        item.scope;
      out.className = "readback ok";
    } catch (e) {
      out.className = "readback bad";
      out.textContent =
        e instanceof SyntaxError
          ? "We couldn’t read that file. Choose the JSON file saved with Download decision."
          : e.message;
    }
    evt.target.value = "";
  }
  async function compare(live) {
    const serial = ++generation,
      form = $id("term-form"),
      dest = $id("terms-result");
    if (!form || !dest) return;
    const test = {
      ...original,
      scope: form.scope.value,
      budgetUSD: +form.amount.value,
      version: +form.version.value,
    };
    const change = $id("edit-summary");
    form.querySelector('[data-document="plus"]').disabled =
      !form.amount.validity.valid ||
      form.amount.valueAsNumber >= Number(form.amount.max);
    if (!form.checkValidity() || !test.scope.trim()) {
      dest.className = "readback bad";
      dest.textContent = change.textContent =
        "Enter a whole dollar amount, a proposal version from 1 to 999 and a description of the work.";
      if (live) form.reportValidity();
      return;
    }
    const changed = [];
    if (test.budgetUSD !== original.budgetUSD)
      changed.push(
        "The reviewers approved " +
          usd(original.budgetUSD) +
          ". Your copy says " +
          usd(test.budgetUSD) +
          ".",
      );
    if (test.scope !== original.scope)
      changed.push(
        test.scope === original.scope.replace("200", "100")
          ? "The reviewers approved work on 200 records. Your copy says 100."
          : "The description of the work differs from what the reviewers approved.",
      );
    if (test.version !== original.version)
      changed.push(
        "The reviewers approved version " +
          original.version +
          ". Your copy is version " +
          test.version +
          ".",
      );
    const matches = api.digest(test) === q.awards[0].motion;
    change.textContent = changed.join(" ");
    const result = matches
      ? "Your copy matches the saved decision."
      : "Your copy differs from the saved decision. The reviewers would need to approve the changes.";
    dest.className = "readback " + (matches ? "ok" : "bad");
    dest.textContent = result + (live ? " Checking Stellar…" : "");
    if (!live) return;
    try {
      const current = await api.inspect(q);
      if (serial !== generation) return;
      const sameAward = api.equal(current.awards[0], q.awards[0]);
      const equal = sameAward && current.awards[0].motion === api.digest(test);
      dest.className = "readback " + (equal ? "ok" : "bad");
      dest.textContent =
        (equal
          ? "Verified on Stellar. The amount, work and version match the approved proposal."
          : sameAward
            ? "Checked on Stellar. " +
              changed.join(" ") +
              " The original votes don’t cover this copy."
            : "Stellar’s record differs from the saved example. We can’t verify this decision.") +
        " Testnet ledger " +
        nk(current.ledger) +
        ".";
    } catch {
      if (serial === generation)
        dest.textContent =
          result +
          " We checked the saved example only. We couldn’t reach the record on Stellar. Try again later.";
    }
  }
  document.addEventListener("click", (evt) => {
    const b = evt.target.closest("[data-document]");
    if (!b) return;
    evt.preventDefault();
    const form = $id("term-form");
    switch (b.dataset.document) {
      case "reset":
        form.reset();
        compare(false);
        break;
      case "plus":
        if (
          form.amount.validity.valid &&
          form.amount.valueAsNumber < Number(form.amount.max)
        )
          form.amount.value = form.amount.valueAsNumber + 1;
        else {
          form.amount.reportValidity();
          form.amount.focus();
          break;
        }
        compare(false);
        break;
      case "scope":
        form.scope.value = original.scope.replace("200", "100");
        compare(false);
        break;
      case "compare":
        compare(true);
        break;
      case "details":
        show(
          "Recorded terms",
          statement(q, 0, q.awards[0]) +
            explorer(e.tx, "Check the transaction"),
        );
        break;
      case "download":
        save(award, "nextseat-v2-receipt");
        break;
      case "history":
        show(
          "Civic Archive · $12,500 example",
          "<h2>What happened during this review?</h2><p>Stellar recorded 11 transactions. Two attempts failed during testing, before anyone signed or sent them.</p>" +
            [...q.setup, ...q.steps]
              .map(
                (a) =>
                  `<div class="term-log"><b>${escape({ "leave-archive": "Ari steps aside from Civic Archive", "accept-archive": "Dee agrees to review Civic Archive", "altered-budget": "Stellar blocks the change to $12,501", "record-archive": "Stellar records the $12,500 decision", replay: "Stellar blocks a second entry for this grant" }[a.id] || activityTitle(a))}</b>${a.tx ? explorer(a.tx, "Ledger " + nk(a.ledger)) : tag("Blocked · #" + a.code, "amber")}</div>`,
              )
              .join("") +
            btn(
              "Download review records " + icon("file"),
              "download",
              "outline",
            ),
        );
        break;
    }
  });
  return { testing, capsule, research };
})();
