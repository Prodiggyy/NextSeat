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
    leave: "Leave",
    record: "Record",
    timeout: "Expire offer",
    accept: "Accept",
  };
  const errors = {
    1: "Invalid setup",
    2: "No such grant",
    3: "The seat has changed. Refresh the current revision.",
    4: "The seat belongs to another reviewer.",
    5: "There’s no offer to accept.",
    6: "The offer expired.",
    7: "The deadline has not passed.",
    8: "A replacement still needs to accept.",
    9: "No eligible alternate is available.",
    10: "The grant does not match.",
    11: "That reviewer already voted.",
    12: "Two valid approvals are required.",
    13: "The review window is still open.",
    14: "The decision is final.",
    15: "This award is already recorded.",
    16: "The panel is unavailable.",
    17: "The requested window is too long.",
  };
  function intro() {
    const online = !!sessionToken;
    const info = heading(
      "Live round · Stellar Testnet",
      "You run <em>the panel.</em>",
      "Start with three empty ballots. Approve a grant, disclose a conflict or decline an offer. You control all six reviewer accounts for this exercise.",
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
      '<section class="paper"><div class="sectionhead"><h2>Eligible alternates</h2>' +
      link("Edit in lab " + icon("right"), "matches") +
      "</div>" +
      seatList +
      '<p class="hint">If all three seats open at once, this list can cover ' +
      matrix.score +
      " of 3. The rules lock at deployment.</p></section>";
    let start;
    if (loading) start = "<h2>Checking local runner…</h2>";
    else if (online)
      start =
        "<h2>Ready to deploy</h2><p>Publishing creates disposable Testnet accounts and two new contracts. Each valid action you choose sends a public Testnet transaction. Invalid calls stop at simulation.</p>" +
        button(
          "Deploy my Testnet round " + icon("right"),
          'data-live-action="start"',
          "primary",
        ) +
        '<p class="hint">No wallet or real funds. Keep this local server running. Stopping it discards the keys.</p>';
    else
      start =
        "<h2>Enable the Python runner</h2><p>For the original title-only round, use Python 3.11 or later in the project folder.</p><pre>python -m pip install -r stellar/requirements.txt\npython serve.py --enable-testnet</pre><p>Open the printed address with #local appended. The browser-native Live round works without Python.</p>" +
        link("Explore the recorded round " + icon("right"), "room", "outline");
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
      return tag(number >= c.ready ? "Ready" : "Review window", "purple");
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
              ? submit("Expire offer", "timeout", null)
              : submit("Accept", "accept", rank) +
                submit("Decline", "leave", rank, "text");
          else
            action =
              (v ? autograph(ns[rank]) : submit("Approve", "approve", rank)) +
              (i === 0 ? submit("Recuse", "leave", rank, "text") : "");
        } else if (v) action = autograph(ns[rank]);
        return voterLine(
          ns[rank] || "Vacant",
          pending
            ? "Offer pending"
            : empty
              ? "No alternate"
              : i
                ? "Fixed reviewer"
                : "Review seat",
          action,
        );
      })
      .join("");
    const ready = c.ready && ledger >= c.ready;
    const hint = c.finalized
      ? "The award is sealed. Repeating the request will test duplicate protection."
      : offered
        ? expired
          ? "This offer expired. Ask the panel to rematch."
          : "Offer to " +
            ns[c.rank] +
            " expires in " +
            (c.deadline - ledger) +
            (c.deadline - ledger === 1 ? " ledger." : " ledgers.") +
            " Declining triggers a new assignment."
        : c.rank === 6
          ? "No eligible reviewer is available to fill this seat."
          : c.ready
            ? ready
              ? "The review window has closed. You can record the award."
              : "Review window · " +
                (c.ready - ledger) +
                (c.ready - ledger === 1
                  ? " more ledger before registration."
                  : " more ledgers before registration.")
            : "Two votes are needed. You can try recording early to see the contract refuse.";
    const record = submit(
      c.finalized
        ? "Try recording twice"
        : ready
          ? "Record award"
          : "Try to record",
      "record",
      null,
      "primary",
    );
    const status = networkIssue
      ? "Lost contact with the runner. Reconnecting…"
      : busy
        ? "Checking the call on Stellar Testnet…"
        : last
          ? last.tx
            ? "Confirmed · " +
              g[last.i] +
              " · " +
              buttonLabel[last.fn] +
              " · ledger " +
              nk(last.ledger)
            : "Simulation refused · #" +
              last.code +
              " · " +
              (errors[last.code] || "No transaction sent.")
          : "Contracts deployed. Choose a grant, then act for a reviewer.";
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
      '<h2>Choose a grant to review</h2><p>Each action uses a disposable account. Successful calls are public. You control all the seats.</p></div><div class="chooser">' +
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
      label("Rev " + c.rev) +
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
            "Check live receipt " + icon("right"),
            "data-live-verify",
            "text",
          ) + '<p id="live-verdict"></p>'
        : "") +
      "</section></div>" +
      '<div class="round"><div class="sectionhead"><h2>Round history</h2>' +
      button("Export run " + icon("file"), "data-live-export") +
      "</div>" +
      history +
      '<div class="after">' +
      explorer(proof.panel, "Panel contract", "contract") +
      explorer(proof.registry, "Award registry", "contract") +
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
          "Live round",
          "Round <em>interrupted.</em>",
          "The runner could not finish this request. Check the terminal and your Testnet connection. Restart the server to clear this session.",
        ) + link("Open recorded round", "room", "outline");
    else if (view.phase === "starting" || !view.states?.length)
      main.innerHTML =
        heading(
          "Stellar Testnet · deploying",
          "Setting <em>the table.</em>",
          "Funding disposable accounts and deploying your panel and award registry. This can take a minute. You can visit another tab while the server works.",
        ) + '<progress aria-label="Deploying on Testnet"></progress>';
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
      toast("Request interrupted. Check the live round before retrying.");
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
        "Live award",
        "<h2>" +
          view.proof.grants[active] +
          '</h2><p>Check the live registry and confirmed transaction for your custom award.</p><div id="audit-status" role="status"></div>' +
          explorer(row.tx, "Open transaction") +
          button(
            "Save live receipt " + icon("file"),
            "data-live-save",
            "outline",
          ) +
          '<label class="pick">Check another copy from this round<input id="receipt-file" type="file" accept=".json,application/json"></label>',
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
