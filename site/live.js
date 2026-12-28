"use strict";
// The replay never calls this service to sign. Only the explicit buttons in
// Live round invoke the separate, loopback-only disposable-account session.
const liveRoom = (() => {
  let active = 0,
    view = null,
    poll,
    job = 0,
    requesting = false,
    networkIssue = false,
    sessionToken = "",
    fingerprint = "",
    loading = true;
  const buttonLabel = {
    approve: "Approve",
    leave: "Step aside or decline",
    record: "Record decision",
    timeout: "Close expired offer",
    accept: "Accept seat",
  };
  const errors = {
    1: "Check the reviewers and replacement rules.",
    2: "Select one of the three grants.",
    3: "The seat changed. Check who holds it now.",
    4: "The seat belongs to another reviewer.",
    5: "There’s no open offer for this seat.",
    6: "The offer expired. Close it to check for a replacement.",
    7: "The reviewer still has time to respond.",
    8: "The replacement must accept the seat first.",
    9: "No eligible replacement is available.",
    10: "Check the grant title against the original proposal.",
    11: "That reviewer already voted.",
    12: "Two reviewers must approve this grant.",
    13: "Wait until the review period ends.",
    14: "The decision is final.",
    15: "The registry already has this decision.",
    16: "The panel is unavailable.",
    17: "Choose a shorter review period.",
  };
  function intro() {
    const online = !!sessionToken;
    const info = heading(
      "Local Python demo · Stellar Testnet",
      "Run a review <em>locally</em>",
      "You play all six roles. In this original demo, reviewers approve the grant title only. Choose Run a review to include a budget and a description.",
    );
    const matrix = assignment(masks, true);
    const seatList = p.grants
      .map(
        (name, i) =>
          '<div class="config-row"><span class="stamp t' +
          i +
          '">' +
          motif(i) +
          "</span><b>" +
          name +
          "</b><span>" +
          p.names
            .slice(3)
            .filter((n, j) => masks[i] & (1 << j))
            .join(", ")
            .replace(/^$/, "None") +
          "</span></div>",
      )
      .join("");
    const panel =
      '<section class="paper"><div class="sectionhead"><h2>Who can step in?</h2>' +
      link("Choose replacements " + icon("right"), "matches") +
      "</div>" +
      seatList +
      '<p class="hint">If all three grants need replacements, these reviewers can cover ' +
      matrix.score +
      " of 3. You can’t change the list after the review starts.</p></section>";
    let start;
    if (loading) start = "<h2>Checking your Python server…</h2>";
    else if (online)
      start =
        "<h2>Ready to start</h2><p>Starting creates temporary accounts and two public Testnet contracts. NextSeat tests each action before signing. Only actions that pass go to Testnet as transactions.</p>" +
        button(
          "Start on Testnet " + icon("right"),
          'data-live-action="start"',
          "primary",
        ) +
        '<p class="hint">Fees use free test tokens. No wallet or grant money is needed. Stopping the server deletes the keys.</p>';
    else
      start =
        "<h2>Start the Python server</h2><p>Run these commands in the project folder with Python 3.11 or later.</p><pre>python -m pip install -r stellar/requirements.txt\npython serve.py --enable-testnet</pre><p>Add #local to the end of the address the server prints, then open it in your browser. For a review without Python, choose Run a review.</p>" +
        link("Grant review demo " + icon("right"), "room", "outline");
    return (
      info +
      '<div class="lab live-config">' +
      panel +
      '<section class="paper output">' +
      start +
      "</section></div>"
    );
  }
  function stateTag(c, number) {
    if (c.finalized) return tag("Recorded", "green");
    if (c.rank === 6) return tag("Vacant", "amber");
    if (c.pending)
      return tag(number >= c.deadline ? "Expired" : "Offer open", "amber");
    if (c.ready)
      return tag(
        number >= c.ready ? "Ready to record" : "Waiting period",
        "purple",
      );
    return tag(count(c) ? "In review" : "No votes");
  }
  function current() {
    const { proof, ledger, states, last, phase } = view,
      c = states[active],
      busy = phase === "working" || requesting,
      ns = proof.names,
      g = proof.grants,
      offered = c.pending,
      expired = offered && ledger >= c.deadline;
    const submit = (title, fn, rank, cls = "outline") =>
      button(
        title,
        'data-live-action="' +
          fn +
          '" data-rank="' +
          (rank ?? "") +
          '" data-rev="' +
          c.rev +
          '"' +
          (busy || networkIssue ? " disabled" : ""),
        cls,
      );
    const select = g
      .map((name, i) =>
        button(
          "<span>" + name + "</span>",
          'data-live-select="' + i + '" aria-pressed="' + (active === i) + '"',
          "choose",
        ),
      )
      .join("");
    const seats = [c.rank, 1, 2]
      .map((rank, i) => {
        const pending = !i && offered,
          v = voter(c, i),
          empty = rank === 6;
        let action = "";
        if (!c.finalized && !empty) {
          if (pending)
            action = expired
              ? submit("Close expired offer", "timeout", null)
              : submit("Accept seat", "accept", rank) +
                submit("Decline", "leave", rank, "text");
          else
            action =
              (v ? autograph(ns[rank]) : submit("Approve", "approve", rank)) +
              (i === 0 ? submit("Step aside", "leave", rank, "text") : "");
        } else if (v) action = autograph(ns[rank]);
        return voterLine(
          ns[rank] || "Vacant",
          c.finalized
            ? v
              ? "Approved"
              : "Didn’t vote"
            : pending
              ? expired
                ? "Offer expired"
                : "Seat offered"
              : empty
                ? "No replacement"
                : i
                  ? "Stays on the panel"
                  : "Can step aside",
          action,
        );
      })
      .join("");
    const ready = c.ready && ledger >= c.ready;
    const hint = c.finalized
      ? "The decision is final. Try recording again to see the registry refuse a duplicate."
      : offered
        ? expired
          ? "Close the expired offer to check for another replacement."
          : "Offer to " +
            ns[c.rank] +
            " expires in " +
            (c.deadline - ledger) +
            (c.deadline - ledger === 1 ? " ledger." : " ledgers.") +
            " Accepting adds no vote. Declining starts a search for another reviewer."
        : c.rank === 6
          ? "No eligible reviewer is available to fill this seat."
          : c.ready
            ? ready
              ? "The wait is over. You can record the decision now."
              : "Wait " +
                (c.ready - ledger) +
                (c.ready - ledger === 1
                  ? " more ledger to record the decision."
                  : " more ledgers to record the decision.")
            : "Two approvals start a six-ledger wait. Try recording early to see why the registry refuses.";
    const record = submit(
      c.finalized
        ? "Try recording again"
        : ready
          ? "Record decision"
          : "Try to record",
      "record",
      null,
      "primary",
    );
    const status = networkIssue
      ? "Lost contact with the Python server. Reconnecting…"
      : busy
        ? "Checking your action on Stellar Testnet…"
        : last
          ? last.tx
            ? "Confirmed · " +
              g[last.i] +
              " · " +
              buttonLabel[last.fn] +
              " · ledger " +
              nk(last.ledger)
            : "No transaction sent · simulation #" +
              last.code +
              " · " +
              (errors[last.code] || "No transaction sent.")
          : "The panel is ready. Choose a grant and approve as a reviewer.";
    const history = proof.steps
      .slice()
      .reverse()
      .map(
        (e) =>
          '<div class="logline"><span>' +
          g[e.i] +
          "</span><span>" +
          buttonLabel[e.fn] +
          (e.rank == null ? "" : " · " + ns[e.rank]) +
          "</span><span>" +
          (e.tx
            ? explorer(e.tx, "Ledger " + nk(e.ledger))
            : tag("Simulation · #" + e.code, "amber")) +
          "</span></div>",
      )
      .join("");
    return (
      '<div class="live-head">' +
      label("<i></i> Your Testnet round · ledger " + nk(ledger)) +
      '<h2>Choose a grant to review</h2><p>Select Approve to sign a public Testnet vote. If a reviewer steps aside, only their vote on this grant disappears.</p></div><div class="chooser">' +
      select +
      '</div><div class="livebody"><section class="paper liveboard"><div class="sectionhead"><h2>' +
      g[active] +
      "</h2>" +
      stateTag(c, ledger) +
      '</div><div class="liveset">' +
      seats +
      "</div></section>" +
      '<section class="paper review"><div class="sectionhead"><h2>' +
      ballot(c) +
      "</h2>" +
      label("Seat revision " + c.rev) +
      "</div><p>" +
      hint +
      "</p>" +
      record +
      '<div class="feedback ' +
      (busy ? "busy" : last && !last.tx ? "caution" : "") +
      '" role="status">' +
      status +
      "</div>" +
      (c.finalized
        ? button(
            "Check this decision " + icon("right"),
            "data-live-verify",
            "text",
          ) + '<p id="live-verdict"></p>'
        : "") +
      "</section></div>" +
      '<div class="round"><div class="sectionhead"><h2>Review activity</h2>' +
      button("Download activity " + icon("file"), "data-live-export") +
      "</div>" +
      history +
      '<div class="after">' +
      explorer(proof.panel, "Panel contract", "contract") +
      explorer(proof.registry, "Decision registry", "contract") +
      "</div></div>"
    );
  }
  function redraw(force = false) {
    if (page !== "local") return;
    const state = JSON.stringify([
      view?.phase,
      view?.ledger,
      view?.last,
      active,
      requesting,
      networkIssue,
      !!sessionToken,
      loading,
    ]);
    if (!force && state === fingerprint) return;
    fingerprint = state;
    const focused = document.activeElement;
    let key = focused?.dataset?.liveAction,
      keyRank = focused?.dataset?.rank;
    if (!view || view.phase === "idle") main.innerHTML = intro();
    else if (view.phase === "error")
      main.innerHTML =
        heading(
          "Local Python demo",
          "Review <em>interrupted</em>",
          "Check the Python terminal and your Testnet connection. Restarting the server clears this review and deletes its keys.",
        ) + link("Grant review demo", "room", "outline");
    else if (view.phase === "starting" || !view.states?.length)
      main.innerHTML =
        heading(
          "Local Python demo · Stellar Testnet",
          "Setting up <em>your review</em>",
          "The server is creating temporary accounts, a review panel and a decision registry. Keep it running. This can take a minute.",
        ) + '<progress aria-label="Setting up your Testnet review"></progress>';
    else main.innerHTML = current();
    if (key && keyRank !== undefined)
      document
        .querySelector(
          '[data-live-action="' + key + '"][data-rank="' + keyRank + '"]',
        )
        ?.focus({ preventScroll: true });
  }
  function schedule() {
    clearTimeout(poll);
    if (page === "local" && sessionToken && view?.phase !== "idle")
      poll = setTimeout(update, view?.phase === "ready" ? 4000 : 1600);
  }
  async function update() {
    if (requesting) return;
    const id = ++job;
    try {
      if (!sessionToken && location.hostname === "127.0.0.1") {
        const status = await json("/api/status");
        if (status.enabled) sessionToken = status.token;
      }
      const next = sessionToken ? await json("/api/room") : null;
      if (id !== job) return;
      view = next;
      networkIssue = false;
    } catch {
      networkIssue = true;
    }
    if (id === job) {
      loading = false;
      redraw();
      schedule();
    }
  }
  async function action(el) {
    if (requesting || !sessionToken) return;
    const { liveAction: fn, rank, rev } = el.dataset;
    const body =
      fn === "start"
        ? { fn, masks: [...masks] }
        : { fn, i: active, rank: rank === "" ? null : +rank, rev: +rev };
    ++job;
    requesting = true;
    clearTimeout(poll);
    el.disabled = true;
    try {
      view = await json("/api/room", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-NextSeat": sessionToken,
        },
        body: JSON.stringify(body),
      });
      networkIssue = false;
    } catch {
      toast("Request interrupted. Check the latest votes before trying again.");
      sessionToken = "";
    } finally {
      requesting = false;
      redraw(true);
      update();
    }
  }
  document.addEventListener("click", (evt) => {
    const el = evt.target.closest("button");
    if (!el || page !== "local") return;
    if (el.dataset.liveAction) return action(el);
    if (el.dataset.liveSelect !== undefined) {
      active = +el.dataset.liveSelect;
      redraw();
      document
        .querySelector('[data-live-select="' + active + '"]')
        .focus({ preventScroll: true });
    }
    if ("liveExport" in el.dataset) save(view.proof, "nextseat-live");
    if ("liveSave" in el.dataset)
      save(
        receipt(active, view.proof),
        "nextseat-live-receipt-" + (active + 1),
      );
    if ("liveVerify" in el.dataset) {
      const row = view.proof.steps.find(
        (x) => x.fn === "record" && x.i === active && x.tx,
      );
      show(
        "Testnet decision",
        "<h2>" +
          view.proof.grants[active] +
          '</h2><p>Checking the decision against the public registry and Testnet transaction.</p><div id="audit-status" role="status"></div>' +
          explorer(row.tx, "Open transaction") +
          button(
            "Download receipt " + icon("file"),
            "data-live-save",
            "outline",
          ) +
          '<label class="pick">Check another receipt from this review<input id="receipt-file" type="file" accept=".json,application/json"></label>',
      );
      document.getElementById("receipt-file").round = view.proof;
      audit(receipt(active, view.proof), auditTarget(), view.proof);
    }
  });
  return () => {
    redraw(true);
    update();
  };
})();
