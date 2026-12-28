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
    `<section class="highlight"><div><span class="label">The $1 test · Separate round</span><h2>Would one extra dollar get through?</h2><p>Dee and Bea approved $12,500. Check the budget, deliverable and voting rules they signed.</p></div>${link("Test a $1 change " + icon("right"), "terms", "primary")}</section>`;
  const research = () =>
    `<section class="field"><div>${label("The public record")}<h2>Eleven decisions. One recusal.</h2></div><div><p>The July 6 minutes from Zcash Community Grants attribute comments on ten decided proposals to one reviewer. On Zaino, the same reviewer stepped aside from discussion and voting. The committee approved Zaino.</p><p>A per-proposal permission list can handle that distinction. NextSeat lets a separate award registry enforce it. This program did not use NextSeat.</p><div class="refs">${external("https://forum.zcashcommunity.com/t/zcash-community-grants-zcg-meeting-minutes-7-6-2026/56577", "Read the minutes")}${external(source + "/blob/main/research/grants.md", "Inspect the six checks")}</div></div></section>`;
  function testing() {
    main.innerHTML = `<section class="deskhead"><div>${label("The $1 test · Stellar Testnet")}<h1>Can you slip in a dollar?</h1>
  <p>A separate panel approved Civic Archive for $12,500. Edit one detail and compare it with the signed decision.</p></div>${link("Run a new vote " + icon("right"), "live", "outline")}</section>
  <div class="lab terms"><form class="paper brief" id="term-form">
  <div class="sectionhead"><h2>Civic Archive</h2>${btn("Reset " + icon("reset"), "reset")}</div>
  <div class="amounts"><label>Requested USD<input type="number" name="amount" value="12500" min="1" max="999999999" required></label>
  <label>Version<input type="number" name="version" value="1" min="1" max="999" required></label></div>
  <label>Deliverable<textarea rows="3" name="scope" maxlength="260" required>${escape(original.scope)}</textarea></label>
  <div class="refs">${btn("Add $1 " + icon("right"), "plus", "outline")}${btn("Change deliverable", "scope", "outline")}</div>
  <p class="hint">Edits stay on your device. Checking live reads the original contract addresses only.</p></form>
  <section class="paper output verdict"><div class="sectionhead">${label("Recorded award · revision 2")}${btn(icon("file") + " Details", "details")}</div>
  <h2>${usd(original.budgetUSD)} <small>USD</small></h2><p>${escape(original.scope)}</p>
  <dl><dt>Approved by</dt><dd>${names(q.awards[0])}</dd><dt>Registered at</dt><dd>${explorer(e.tx, "Ledger " + nk(e.ledger))}</dd></dl>
  <div id="terms-result" role="status"></div>${btn("Check live registry " + icon("right"), "compare", "primary")}</section></div>
  <section class="field proofstory"><div>${label("Same reviewer set · same revision")}<h2>Why $12,501 failed.</h2></div><div><p>Once the review period ended, the relayer tried to register $12,501. The registry asked the panel to seal the revised amount. Testnet simulation returned contract error #10, a proposal mismatch. No transaction was sent.</p><p>At the next ledger the original $12,500 decision was recorded. You can check the signed transaction, deployed code and registry using the standalone verifier.</p>
  <div class="refs">${btn("Download full evidence " + icon("file"), "download", "outline")}${external(source + "/blob/main/verify/PACKET.md", "Verification guide")}</div>
  <div class="refs">${btn("Show all 13 calls " + icon("right"), "history")}</div></div></section>
  <section class="compare-file paper"><h2>Check a decision from your own round</h2><p>Enter the registry address you trust, then select the decision file from Live round. The file stays in your browser. Only contract addresses go to Stellar.</p>
  <label>Expected registry<input id="registry-pin" autocomplete="off" placeholder="C…" maxlength="56" spellcheck="false"></label><label class="pick">Select a downloaded decision<input type="file" id="typed-receipt" accept=".json,application/json"></label><div id="decision-result" role="status"></div></section>`;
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
    try {
      if (file.size > 64000)
        throw Error("Choose a downloaded decision file under 64 KB.");
      const d = JSON.parse(await file.text());
      if (
        !StellarSdk.StrKey.isValidContract(pin) ||
        pin !== d?.bundle?.registry
      )
        throw Error(
          "The supplied registry address does not match this decision.",
        );
      if (d?.schema !== "nextseat/decision-2" || ![0, 1, 2].includes(d.index))
        throw Error("Choose the decision JSON from a browser round.");
      out.textContent = "Reading the live panel and award registry…";
      const s = await api.inspect(d.bundle);
      if (!s.awards[d.index] || !api.equal(d.award, s.awards[d.index]))
        throw Error(
          "Decision mismatch. The live award does not match this copy.",
        );
      const item = d.bundle.packets[d.index];
      out.textContent =
        "Verified at Testnet ledger " +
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
          ? "Invalid JSON. Choose a downloaded decision."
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
    const changed = Object.keys(test)
      .filter((k) => test[k] !== original[k])
      .map(
        (k) =>
          ({ scope: "deliverable", budgetUSD: "budget", version: "version" })[
            k
          ],
      );
    const matches = api.digest(test) === q.awards[0].motion;
    const result = matches
      ? "Proposal matches."
      : "Mismatch in " + changed.join(" and ") + ".";
    dest.className = "readback " + (matches ? "ok" : "bad");
    dest.textContent =
      result +
      (live ? " Checking Testnet…" : " Compared with the saved award.");
    if (!live) return;
    try {
      const current = await api.inspect(q);
      if (serial !== generation) return;
      const equal =
        api.equal(current.awards[0], q.awards[0]) &&
        current.awards[0].motion === api.digest(test);
      dest.className = "readback " + (equal ? "ok" : "bad");
      dest.textContent =
        (equal
          ? "Verified. The live registry holds these exact terms."
          : "The live registry does not match these terms.") +
        " Testnet ledger " +
        nk(current.ledger) +
        ".";
    } catch {
      if (serial === generation)
        dest.textContent =
          result +
          " Compared locally. Live read unavailable. Testnet may have reset.";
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
        form.reset();
        form.amount.value = original.budgetUSD + 1;
        compare(false);
        break;
      case "scope":
        form.reset();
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
          "Open Works 01 · Testnet",
          "<h2>Every call</h2><p>Eleven confirmed transactions. Two refused simulations.</p>" +
            [...q.setup, ...q.steps]
              .map(
                (a) =>
                  `<div class="term-log"><b>${escape(a.label || a.id)}</b>${a.tx ? explorer(a.tx, "Ledger " + nk(a.ledger)) : tag("Simulated · #" + a.code, "amber")}</div>`,
              )
              .join("") +
            btn(
              "Download full evidence " + icon("file"),
              "download",
              "outline",
            ),
        );
        break;
    }
  });
  return { testing, capsule, research };
})();
