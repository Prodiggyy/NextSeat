"use strict";
// A guided replay, a separate sponsor check and the evidence for the same grant.
const experience = (() => {
  const net = createTestnet(StellarSdk, {}),
    api = createReview(StellarSdk, net, NS_RELEASE);
  const evidence = NS_MILESTONE,
    doc = evidence.decision,
    bundle = doc.bundle,
    proposal = bundle.packet.form;
  const esc = studio.escape,
    money = studio.usd,
    yes = (s) => api.names.filter((_, i) => s.votes & (1 << i)).join(" and ");
  const event = (label, rank) =>
    evidence.events.find(
      (x) =>
        x.label === label && x.tx && (rank === undefined || rank === x.rank),
    );
  const reviewScenes = [
    [
      "Start",
      "Replace a reviewer.",
      "Keep the other votes.",
      "When a grant reviewer has a conflict of interest, NextSeat finds a replacement, keeps the other votes and lets anyone check the decision on Stellar.",
      "Try the grant review",
      "How it works",
      null,
    ],
    [
      "Conflict",
      "Would you count",
      "Ari’s vote?",
      "Civic Archive wants $12,500 to digitize 200 public records. Ari and Bea vote yes. Then Ari says, “I work there.” In this fictional review inspired by the Stellar Community Fund, Ari must step aside.",
      "Remove Ari’s vote",
      "See the votes",
      event("approve", 1),
    ],
    [
      "Replacement",
      "Bea’s vote",
      "still counts.",
      "Ari’s vote is gone. This grant needs two approvals. NextSeat invites Dee, the first available backup, to take Ari’s place.",
      "Accept as Dee",
      "Check the change",
      event("leave", 0),
    ],
    [
      "Vote",
      "Dee still needs",
      "to vote.",
      "Dee agreed to review the grant. Bea is still the only person who voted yes. Dee can now approve the proposal or vote against it.",
      "Vote yes as Dee",
      "See the panel",
      event("accept", 3),
    ],
    [
      "Decision",
      "Two votes.",
      "One exact amount.",
      "After a short wait for conflicts, the panel recorded Bea’s and Dee’s approvals on Stellar. The sponsor can now check exactly what they approved.",
      "Try adding $1",
      "View decision",
      event("seal"),
    ],
    [
      "Sponsor",
      "They approved",
      "$12,500.",
      "Would the same votes cover $12,501? Ask the sponsor’s contract on Stellar Testnet. This check simulates a request and sends no money.",
      "Test $12,501 on Stellar",
      "See the original",
      event("seal"),
    ],
    [
      "Milestone",
      "The extra dollar",
      "was refused.",
      "The original $12,500 proposal passed. The sponsor sent Civic Archive 1 test XLM to demonstrate the first payment. No real dollars moved.",
      "See the receipt",
      "Run a review",
      event("release"),
    ],
  ];
  let step = 0,
    tip = "",
    busy = false,
    checkID = 0;
  const action = (txt, key, kind = "text") =>
    button(txt, 'data-stage="' + key + '"', kind);
  const txlink = (entry, txt) => explorer(entry.tx, txt);
  const line = (t) =>
    `<span class="roll"><span>${t.replace(/\.$/, "<b>.</b>")}</span></span>`;
  function home() {
    const [name, a, b, copy, cta, more] = reviewScenes[step];
    const back = button(
      icon("left"),
      'data-stage="back" aria-label="Previous step" ' +
        (step ? "" : "disabled"),
      "transport",
    );
    const forward = button(
      icon(step === 6 ? "reset" : "right"),
      'data-stage="forward" aria-label="' +
        (step === 6 ? "Restart replay" : "Next step") +
        '"',
      "transport",
    );
    const segments = reviewScenes
      .map(([name], i) =>
        button(
          `<span aria-hidden="true">${name}</span>`,
          `data-stage="${i}" aria-label="${name}" ${i === step ? 'aria-current="step"' : ""}`,
          "scene " + (step === i ? "active" : step > i ? "passed" : ""),
        ),
      )
      .join("");
    main.innerHTML = `<section class="feature presentation" data-phase="${step}" data-shot="${step < 2 ? "first" : step < 4 ? "second" : "third"}" aria-label="Guided replay on Stellar Testnet">
  <div class="poster frame"><div class="script"><h1>${line(a)} ${line(b)}</h1><p>${copy}</p>
  <div class="playback">${action(cta + icon("right"), "next", "primary")}${step === 6 ? link(more + icon("out"), "live") : action(more + icon("out"), "more")}</div>
  <p class="stage-tip" role="status">${esc(tip)}</p></div></div>
  <div class="track frame" role="group" aria-label="Replay controls">${back}<div class="reel">${segments}</div>${forward}</div>
 </section>
 <section class="spread verdict-tour">
 <div><h2>Can a sponsor pay the wrong amount?</h2><p>Test the decision yourself. Change $12,500 to $12,501 and ask Stellar to check the sponsor’s rules.</p>${link("Check the grant" + icon("right"), "terms", "primary")}</div>
 <div class="ticket"><h3>${esc(proposal.title)}</h3><p>${esc(proposal.scope)}</p>
 <dl><dt>Approved by</dt><dd>Bea and Dee</dd><dt>Grant budget</dt><dd>$12,500</dd><dt>Test payment</dt><dd>1 test XLM</dd></dl>${txlink(event("release"), "View payment on Stellar")}</div></section>
 <section class="spread callout"><h2>What if Bea has the conflict?</h2><div><p>Choose your own proposal and voting rules. Any reviewer can step aside. Try a rejection, a second conflict or a missed invitation on Stellar Testnet.</p><div class="refs">${link("Run a review" + icon("right"), "live", "primary")}${link("Compare workflows" + icon("right"), "compare")}</div></div></section>`;
  }
  function move(i) {
    if (busy) return;
    step = i;
    tip = "";
    home();
    window.scrollTo({ top: 0, behavior: "instant" });
    $('[data-stage="next"]').focus({ preventScroll: true });
    $("#announce").textContent = reviewScenes[step].slice(1, 4).join(" ");
  }
  function explanation(force = false) {
    if (force || step === 0)
      return show(
        "How NextSeat works",
        `<h2>Which votes still count?</h2><p>Imagine a reviewer works for a team asking for money. When the reviewer reports the conflict, NextSeat removes their vote and invites a replacement. The other votes stay.</p>
 <h3>What does Stellar check?</h3><p>One program on Stellar records the review. A separate sponsor program checks who approved the proposal and whether the terms match before making a single test payment.</p>
 <h3>Is this a real grant?</h3><p>This replays a test we ran ourselves. The Stellar Community Fund’s panels inspired the story. The people, grant and voting rules are fictional. No real funds moved.</p>
 <div class="refs">${link("Start a fresh review", "live", "primary")}${link("See the evidence", "proof")}</div>`,
      );
    const e = reviewScenes[step][6],
      voters = step === 1 ? "Ari and Bea" : step < 4 ? "Bea" : "Bea and Dee";
    show(
      "Recorded review",
      `<h2>${voters} voted yes.</h2><p>${reviewScenes[step][3]}</p><h3>${proposal.title} · $12,500</h3><p>${proposal.scope}</p>${txlink(e, "View the recorded step")}${link("View the full record", "proof", "outline")}`,
    );
  }
  async function testDollar(btn) {
    busy = true;
    btn.disabled = true;
    const status = $(".stage-tip");
    status.textContent =
      "Checking the extra dollar with the sponsor on Stellar…";
    try {
      const r = await api.simulate(
        bundle,
        { ...proposal, budgetUSD: proposal.budgetUSD + 1 },
        bundle.sponsor,
      );
      if (r.code !== 10) throw Error("Unexpected sponsor response.");
      busy = false;
      if (page === "room" && status.isConnected) {
        move(6);
        $(".stage-tip").textContent =
          "Checked on Stellar Testnet at ledger " + nk(r.ledger) + ".";
      }
    } catch {
      status.innerHTML =
        "We couldn’t confirm a fresh result. " +
        action("View the recorded result", "forward");
    } finally {
      busy = false;
      btn.disabled = false;
    }
  }
  const stateLink = (b) =>
    addr("Sponsor contract", b.sponsor) +
    explorer(b.sponsor, "Inspect sponsor", "contract") +
    addr("Panel contract", b.panel) +
    explorer(b.panel, "Inspect panel", "contract");
  const title = (a, sub) =>
    `<section class="intro focus-intro"><h1>${a}</h1><p>${sub}</p></section>`;
  function terms() {
    main.innerHTML =
      title(
        "They approved $12,500. Try $12,501.",
        "Edit a copy of the proposal. The sponsor checks it against the grant that Bea and Dee approved. No payment can be sent from this page.",
      ) +
      `
 <section class="spread check-grid"><form class="edit-grant" id="v-terms"><div class="sectionhead"><h2>Your copy</h2>${action("Reset " + icon("reset"), "reset")}</div>
 <label>Budget in dollars<input name="amount" type="number" required min="1" max="999999999" value="12500"></label>
 <div class="refs">${action("Add $1", "plus", "outline")}${action("Try 100 records", "less", "outline")}</div>
 <label>Promised work<textarea name="scope" required rows="3" maxlength="260">${esc(proposal.scope)}</textarea></label>
 <label>Proposal version<input name="version" type="number" value="1" min="1" max="999" required></label>
 <button type="submit" class="primary">Check on Stellar ${icon("right")}</button></form>
 <div class="ticket"><h2>Civic Archive</h2><p>${esc(proposal.scope)}</p><dl><dt>Budget</dt><dd>$12,500</dd><dt>Version</dt><dd>1</dd><dt>Yes votes</dt><dd>Bea and Dee</dd><dt>Already sent</dt><dd>1 test XLM</dd></dl>
 <div id="grant-message" class="result" role="status"></div>${link("See the payment receipt" + icon("right"), "proof")}</div></section>
 <section class="spread callout"><h2>Bring your own decision.</h2><div><p>Verify a decision from a review you ran, using the sponsor’s contract address and the file you downloaded.</p>${link("Verify a decision", "verify", "primary")}</div></section>`;
    const f = $("#v-terms");
    f.onsubmit = (e) => {
      e.preventDefault();
      checkTerms(true);
    };
    f.oninput = () => checkTerms(false);
    checkTerms(false);
  }
  async function checkTerms(live) {
    const id = ++checkID,
      f = $("#v-terms"),
      output = $("#grant-message");
    if (!f) return;
    const copy = {
      ...proposal,
      budgetUSD: +f.amount.value,
      version: +f.version.value,
      scope: f.scope.value.trim(),
    };
    const same = net.equal(copy, proposal);
    output.className = "result";
    try {
      api.validate(copy);
    } catch (e) {
      output.textContent = e.message;
      return;
    }
    if (!live) {
      output.textContent = same
        ? "Matches the saved proposal."
        : "Your copy has changed. Ask Stellar whether these votes still count.";
      return;
    }
    output.textContent = "Reading the vote and simulating a sponsor request…";
    try {
      const r = await api.simulate(bundle, copy, bundle.sponsor);
      if (id !== checkID) return;
      if (same && r.paid && r.code === 15)
        output.textContent =
          "Verified. This is the approved proposal. The sponsor already paid 1 test XLM and blocked a second payment.";
      else if (!same && r.code === 10)
        output.textContent =
          "Refused. " +
          (copy.budgetUSD !== 12500
            ? "The vote covered $12,500. Your copy asks for " +
              money(copy.budgetUSD) +
              "."
            : "The work or version changed.") +
          " A new vote is required.";
      else throw Error("The contract returned an unexpected result.");
      output.classList.add(same ? "good" : "bad");
      output.textContent +=
        " Testnet simulation at ledger " + nk(r.ledger) + ".";
    } catch (e) {
      if (id === checkID) output.textContent = "No fresh result. " + e.message;
    }
  }
  function verifier() {
    main.innerHTML =
      title(
        "Did the panel approve this file?",
        "Get the sponsor contract address separately from the organizer. A file should never decide which sponsor you trust.",
      ) +
      `<section class="spread"><form class="edit-grant" id="v-verify">
 <label>Sponsor contract address<input required name="pin" placeholder="C…" maxlength="56" autocomplete="off"></label>
 <label>Decision file from NextSeat<input type="file" name="decision" accept=".json,application/json" required></label>
 <button type="submit" class="primary">Verify on Stellar ${icon("right")}</button><p>Only public contract addresses go to Stellar. The file stays on this device.</p></form>
 <div class="ticket"><h2>Verification result</h2><div class="result" id="v-result" role="status">Waiting for a file and a sponsor address.</div>${link("Get the sample receipt", "proof")}</div></section>`;
    const f = $("#v-verify"),
      dest = $("#v-result");
    let version = 0;
    f.oninput = () => {
      version++;
      dest.textContent = "Verify the new selection.";
    };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const id = ++version;
      dest.textContent = "Checking the final votes, grant and payment status…";
      try {
        const file = f.decision.files[0];
        if (file.size > 64000)
          throw Error("Choose a decision file under 64 KB.");
        const d = JSON.parse(await file.text()),
          s = await api.verify(d, f.pin.value.trim());
        if (version !== id) return;
        const form = d.bundle.packet.form;
        dest.textContent = `Verified on Stellar at ledger ${nk(s.ledger)}. ${form.title}, version ${form.version}. ${form.scope} Budget ${money(form.budgetUSD)}. ${s.result === 1 ? "Approved by " + yes(s) : "Rejected"}. ${s.paid ? "1 test XLM paid." : "No payment recorded."}`;
      } catch (e) {
        if (version === id)
          dest.textContent =
            "Couldn’t verify this file. " +
            (e instanceof SyntaxError
              ? "Choose the original JSON decision."
              : e.message);
      }
    };
  }
  function proof() {
    const labels = {
      approve: "votes yes",
      accept: "accepts the invitation",
      leave: "steps aside",
      reject: "votes no",
      seal: "Panel records the decision",
      release: "Sponsor sends 1 test XLM",
    };
    const rows = evidence.events
      .map((x) => {
        const name = x.rank >= 0 ? api.names[x.rank] + " " : "";
        const text =
          x.label === "simulate"
            ? "Sponsor checks " + money(x.budgetUSD)
            : name + (labels[x.label] || x.label);
        return `<li><span>${text}</span>${x.tx ? txlink(x, "Ledger " + nk(x.ledger)) : "<span>Simulation · " + { 10: "Terms changed", 12: "Panel has not approved", 15: "Already paid" }[x.code] + "</span>"}</li>`;
      })
      .join("");
    main.innerHTML =
      title(
        "One decision. One test payment.",
        "Civic Archive · The panel approved a $12,500 proposal. The sponsor sent a single test token to demonstrate how a first payment could work.",
      ) +
      `
 <section class="spread record"><div><h2>${money(proposal.budgetUSD)}</h2><p>${proposal.scope} Version 1. Approved by Bea and Dee.</p>
 <div class="refs">${action("Verify on Stellar", "verify-live", "primary")}${action("Download decision", "download", "outline")}</div>
 <p role="status" id="proof-status">This recorded run used fictional details and disposable accounts.</p>
 <div class="refs">${link("Check a file", "verify")}${link("Test the $1 change", "terms")}</div></div>
 <div class="ticket"><h3>First payment</h3><dl><dt>Recipient before</dt><dd>${evidence.before / 1e7} test XLM</dd><dt>Recipient after</dt><dd>${evidence.after / 1e7} test XLM</dd><dt>Difference</dt><dd>+1 test XLM</dd></dl>${txlink(event("release"), "See transfer on Stellar")}${addr("Recipient", bundle.packet.recipient)}</div></section>
 <section class="spread callout"><div><h2>Follow the votes.</h2><p>Only submitted transactions have a transaction link. Simulations show what Stellar would refuse without sending a transaction.</p>
 ${stateLink(bundle)}<div class="refs">${action("Download log", "log", "outline")}${link("Earlier demos", "archive")}</div></div><ol class="trail">${rows}</ol></section>
 <section class="spread callout"><div><h2>What if the panel says no?</h2><p>In a second Testnet run, Canopy asked for $2,400. This panel needed all three yes votes. Bea and Cam stepped aside. Dee and Eli joined. Eli voted no, so the grant was rejected.</p>
 <div class="refs">${action("Verify rejection", "verify-no", "primary")}${action("Download rejected decision", "download-no", "outline")}</div>
 <p role="status" id="no-status">The sponsor refused the original request in simulation. The recipient’s balance stayed at 20 test XLM.</p></div>
 <div class="ticket"><h3>Canopy · No payment</h3><p>A different proposal, panel and sponsor.</p>${txlink(
   NS_REJECTED.events.find((x) => x.tx && x.label === "seal"),
   "See rejected decision",
 )}${addr("Sponsor contract", NS_REJECTED.decision.bundle.sponsor)}</div></section>`;
  }
  function compare() {
    const { grid, scenarios, source } = NS_COMPARISON;
    main.innerHTML =
      title(
        "How many votes need repeating?",
        "The Stellar Community Fund’s Open Track has two panel reviewers, revisions and a later community vote. Explore a simplified model of the review stage.",
      ) +
      `<section class="spread">
 <div class="edit-grant"><label>What happened?<select id="case-choice">${scenarios.map((x, i) => `<option value="${i}">${esc(x.title)}</option>`).join("")}</select></label>
 <div id="scenario"></div><a class="outside" href="${source}" target="_blank" rel="noopener">Read the Fund’s process ${icon("out")}</a></div>
 <div class="ticket" id="estimate" aria-live="polite"></div></section>
 <section class="spread callout"><div><h2>Try a published grant budget.</h2><p>Trustless Work listed $30,000 in XLM for its first milestone in Stellar Community Fund round 31. The proposal included deploying and documenting an escrow contract on Testnet.</p><a class="outside" href="https://communityfund.stellar.org/submissions/recNs5mLS2K2GFKVu" target="_blank" rel="noopener">Read the original proposal ${icon("out")}</a></div>
 <div><h3>What if the budget changed?</h3><p>Use that amount in a new two-person review. Record both approvals, then test $30,001. These reviewers, changes and votes are hypothetical. Both the applicant and the Fund are independent of this demo.</p>${link("Try the $30,000 example" + icon("right"), "live/sample", "primary")}</div></section>
 <section class="spread callout"><div><h2>Timing matters.</h2><p>We tested every way three backups could qualify to review three grants. These counts describe possible combinations, not real grant outcomes.</p>
 ${link("Try the matching tool", "matches", "primary")}</div>
 <div><ol class="bars">${[
   ["First available", grid.first],
   ["First invitation locked in", grid.firstLocked],
   ["NextSeat before acceptance", grid.nextseat],
   ["Independent optimal planner", grid.optimal],
 ]
   .map(
     ([name, n]) =>
       `<li>${name}<b>${n} of ${grid.feasible}</b><meter min="0" max="${grid.feasible}" value="${n}"></meter></li>`,
   )
   .join("")}</ol>
 <p>Of ${grid.tested} combinations, ${grid.feasible} could cover every grant. NextSeat found them all when it could still move invitations. Once accepted, a seat stays assigned.</p>
 <a class="outside" href="https://github.com/Prodiggyy/NextSeat/blob/main/research/comparison.md" target="_blank" rel="noopener">See the assumptions and tests ${icon("out")}</a></div></section>`;
    const select = $("#case-choice");
    select.onchange = () => {
      const row = scenarios[+select.value];
      $("#scenario").innerHTML =
        `<p>${esc(row.change)}</p><p>${esc(row.note)}</p><p>${row.ballot ? "After review, eligible proposals could proceed to a separate community vote. We model that handoff only." : "A hypothetical committee for comparison."}</p>${action("Try a two-reviewer panel", "pair", "primary")}`;
      $("#estimate").innerHTML =
        `<h3>New approvals needed</h3><dl><dt>Restart affected reviews</dt><dd>${row.restart}</dd><dt>Keep valid votes manually</dt><dd>${row.scoped}</dd><dt>NextSeat</dt><dd>${row.nextseat}</dd></dl><p>These are modeled counts. A careful manual process can preserve the same votes. Stellar lets a separate sponsor check the outcome.</p>`;
    };
    select.onchange();
  }
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-stage]");
    if (!b) return;
    e.preventDefault();
    const k = b.dataset.stage;
    if (k === "more") return explanation();
    if (k === "next") {
      if (step === 5) return testDollar(b);
      if (step === 6) {
        location.hash = "proof";
        return;
      }
      return move(step + 1);
    }
    if (k === "back" || k === "forward" || /^\d+$/.test(k))
      return move(
        k === "back"
          ? Math.max(step - 1, 0)
          : k === "forward"
            ? (step + 1) % reviewScenes.length
            : +k,
      );
    if (k === "download") return save(doc, "civic-archive-decision");
    if (k === "log") return save(evidence, "civic-archive-log");
    if (k === "pair") {
      location.hash = "live/two";
      return;
    }
    if (k === "download-no")
      return save(NS_REJECTED.decision, "canopy-decision");
    if (k === "verify-no") {
      const d = NS_REJECTED.decision,
        out = $("#no-status");
      b.disabled = true;
      out.textContent = "Checking the rejected decision with Stellar…";
      try {
        const pin = d.bundle.sponsor;
        const s = await api.verify(d, pin);
        const r = await api.simulate(d.bundle, d.bundle.packet.form, pin);
        if (s.result !== 2 || s.paid || r.code !== 12)
          throw Error("The decision and sponsor do not agree.");
        out.textContent =
          "Verified. The panel rejected Canopy. The sponsor refused the payment in a fresh Testnet simulation at ledger " +
          nk(r.ledger) +
          ".";
      } catch (e) {
        out.textContent = "Could not verify. " + e.message;
      } finally {
        b.disabled = false;
      }
      return;
    }
    if (k === "verify-live") {
      const out = $("#proof-status");
      out.textContent = "Reading both contracts…";
      b.disabled = true;
      try {
        const s = await api.verify(doc, bundle.sponsor);
        out.textContent = `Stellar confirmed approval by ${yes(s)} at this check. ${s.paid ? "1 test XLM paid." : "Payment pending."} Ledger ${nk(s.ledger)}.`;
      } catch (e) {
        out.textContent = "Couldn’t verify. " + e.message;
      } finally {
        b.disabled = false;
      }
      return;
    }
    const f = $("#v-terms");
    if (!f) return;
    if (k === "reset") f.reset();
    if (k === "plus" && f.amount.checkValidity() && +f.amount.value < 999999999)
      f.amount.stepUp();
    if (k === "less") f.scope.value = proposal.scope.replace("200", "100");
    checkTerms(false);
  });
  return {
    api,
    home,
    terms,
    verifier,
    proof,
    compare,
    title,
    stateLink,
    explanation,
  };
})();
