"use strict";
const $ = (s) => document.querySelector(s);
const main = $("main"),
  drawer = $("dialog"),
  article = $("article");
const base = window.NS_PROOF;
let p = base,
  chapter = 0,
  page = "",
  masks = [...p.masks],
  filter = "all",
  server = {},
  toastId,
  pollTimer,
  matchMessage = "",
  matchId = 0,
  checkedTx = new Set();
const glyphs = {
  right: "M4 12h16m-7-7 7 7-7 7",
  left: "M20 12H4m7-7-7 7 7 7",
  out: "M5 19 19 5M6 5h13v13",
  more: "m9 5 7 7-7 7",
  yes: "m4 12 5 5L20 6",
  x: "m6 6 12 12M6 18 18 6",
  hash: "M10 3 6 21M18 3l-4 18M4 9h17M3 15h17",
  copy: "M9 9h11v12H9zM5 16H3V3h11v2",
  reset: "M4 11a8 8 0 1 1 2 7M4 4v7h7",
  play: "M7 4v16l12-8z",
  file: "M6 3h8l4 4v14H6zM9 12h6m-6 4h6M14 3v4h4",
  clock: "M21 12a9 9 0 1 0-18 0 9 9 0 1 0 18 0M12 7v5l3 2",
  info: "M21 12a9 9 0 1 0-18 0 9 9 0 1 0 18 0M12 11v5M12 7.4v.1",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3",
  lines: "M3 5h18M3 12h18M3 19h18",
  expand: "M4 9V4h5m6 0h5v5M4 15v5h5m11-5v5h-5",
};
const icon = (id) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' +
  glyphs[id] +
  '"/></svg>';
const num = (n) => ("0" + n).slice(-2),
  nk = (n) => Number(n).toLocaleString("en-US"),
  by = (id) => p.steps.find((x) => x.id === id);
const short = (x) => x.slice(0, 7) + "…" + x.slice(-6),
  voter = (c, i) => !!(c.votes & (1 << i)),
  count = (c) => [0, 1, 2].filter((i) => voter(c, i)).length;
const explorer = (id, txt, kind = "tx") =>
  '<a class="outside" target="_blank" rel="noopener noreferrer" href="https://stellar.expert/explorer/testnet/' +
  kind +
  "/" +
  id +
  '">' +
  txt +
  " " +
  icon("out") +
  "</a>";
const button = (txt, action, cls = "text") =>
  '<button class="' + cls + '" ' + action + ">" + txt + "</button>";
const openBtn = (txt, key, cls) => button(txt, 'data-open="' + key + '"', cls);
const link = (txt, to, cls = "text") =>
  '<a class="' + cls + '" href="#' + to + '">' + txt + "</a>";
const tag = (txt, cls = "") =>
  '<span class="tag ' + cls + '">' + txt + "</span>";
const label = (txt) => '<span class="label">' + txt + "</span>";
const heading = (pre, headline, subtitle) =>
  '<section class="intro">' +
  label(pre) +
  "<h1>" +
  headline +
  "</h1><p>" +
  subtitle +
  "</p></section>";
const addr = (k, v) =>
  '<div class="address">' +
  label(k) +
  "<div><code>" +
  v +
  "</code>" +
  button(
    icon("copy"),
    'data-copy="' + v + '" aria-label="Copy ' + k + '"',
    "icon",
  ) +
  "</div></div>";
const names = (c) =>
  [p.names[c.rank], p.names[1], p.names[2]]
    .filter((_, i) => voter(c, i))
    .join(" + ");
const steps = [
  [
    "ari-garden",
    "Approval",
    "The deciding vote",
    "just walked out.",
    "Ari and Bea backed a grant. Then Ari disclosed a conflict. Can the decision still stand?",
    "Recuse as Ari",
    "How it works",
    "about",
  ],
  [
    "leave-archive",
    "Recusal",
    "One vote stays.",
    "One disappears.",
    "Bea’s vote stands. Ari’s vote is gone from Civic Archive alone. Dee gets the first offer to take that seat.",
    "Open two more seats",
    "Try recording it",
    "blocked-record",
  ],
  [
    "leave-atlas",
    "Rematch",
    "Three open seats.",
    "A better fit.",
    "Ari leaves two more panels. If Dee takes this seat, two grants need Flo. Give it to Eli and all three grants get a reviewer.",
    "Accept as Eli",
    "Try the old vote",
    "stale",
  ],
  [
    "accept-archive",
    "Acceptance",
    "The seat is Eli’s.",
    "The vote is open.",
    "Eli takes Ari’s place without inheriting Ari’s vote. Bea is still the only reviewer backing the grant.",
    "Approve as Eli",
    "Try one approval",
    "no-quorum",
  ],
  [
    "approve-archive",
    "Review",
    "Two votes again.",
    "Still on hold.",
    "Eli and Bea have approved. The registry waits six ledgers so a reviewer can still step away before the decision is sealed.",
    "Record after review",
    "Try recording early",
    "challenge",
  ],
  [
    "record-archive",
    "Award",
    "Civic Archive",
    "goes on record.",
    "The award registry checked the new panel and sealed the decision. Eli and Bea are the two names on the receipt.",
    "View all three awards",
    "Try recording twice",
    "replay",
  ],
];
const here = () => by(steps[chapter][0]);
const sheet = $("#index-sheet"),
  openMenu = $("#index-open");
openMenu.addEventListener("click", () => {
  openMenu.setAttribute("aria-expanded", "true");
  sheet.showModal();
});
sheet.addEventListener("close", () =>
  openMenu.setAttribute("aria-expanded", "false"),
);
sheet.addEventListener("click", (ev) => {
  if (ev.target.closest("button,a") || ev.target === sheet) sheet.close();
});
function ballot(c) {
  const s = names(c);
  return c.finalized
    ? "Recorded with " + s
    : c.pending
      ? s
        ? s + " signed. The next seat is open."
        : "Waiting for a replacement"
      : s
        ? s + " signed" + (count(c) === 1 ? " · One more vote needed" : "")
        : "Waiting for the first vote";
}
function autograph(name) {
  return (
    '<span class="autograph" aria-label="Signed by ' +
    name +
    '">' +
    icon("yes") +
    '<em aria-hidden="true">' +
    name +
    "</em></span>"
  );
}
function voterLine(name, role, controls) {
  return (
    '<div class="live-seat"><div><h3>' +
    name +
    "</h3><small>" +
    role +
    '</small></div><div class="seat-actions">' +
    controls +
    "</div></div>"
  );
}
function room() {
  const [id, stage, title, end, copy, cta, second, key] = steps[chapter],
    e = here(),
    c = e.states[0];
  const chapters = [
    "The vote",
    "Conflict",
    "Rematch",
    "New reviewer",
    "Review window",
    "The award",
  ];
  const focus = p.names[c.rank];
  const line = (t) =>
    `<span class="roll"><span>${t.replace(/\.$/, "<b>.</b>")}</span></span>`;
  const position = chapter < 2 ? "first" : chapter < 4 ? "second" : "third";
  const rail = chapters
    .map((name, i) =>
      button(
        `<span>${name}</span>`,
        `data-go="${i}" aria-label="${name}" ${chapter === i ? 'aria-current="step"' : ""}`,
        "scene" + (i === chapter ? " active" : i < chapter ? " passed" : ""),
      ),
    )
    .join("");
  const arrow = (dir, delta, txt) =>
    button(
      icon(dir),
      `data-go="${chapter + delta}" aria-label="${txt} step" ${chapter + delta < 0 || chapter + delta >= steps.length ? "disabled" : ""}`,
      "transport",
    );
  const players = [c.rank, 1, 2]
    .map((rank, j) =>
      openBtn(
        `<span>${p.names[rank]}</span><small>${!j && c.pending ? "Has the offer" : voter(c, j) ? "Signed" : c.finalized ? "Didn’t vote" : "Hasn’t voted"}</small>${icon("out")}`,
        "seat-" + j,
        "player",
      ),
    )
    .join("");
  const overview = e.states
    .map((a, i) => {
      const v = names(a);
      const text = a.finalized
        ? `Recorded with ${v}`
        : a.pending
          ? `${p.names[a.rank]} has the offer${v ? " · " + v + " signed" : ""}`
          : v
            ? `${v} signed`
            : "Waiting for the first vote";
      return openBtn(
        `<strong>${p.grants[i]}</strong><span>${text}</span>${icon("out")}`,
        "grant-" + i,
        "entry",
      );
    })
    .join("");
  const scene = `<section aria-label="Recorded grant review" class="feature" data-shot="${position}">
     <div class="poster frame">
      <div class="script">
        <button data-open="about" class="slate"><i aria-hidden="true"></i>Grant review replay</button>
        <h1>${line(title)} ${line(end)}</h1>
        <p>${copy}</p>
        <div class="playback">${button(cta + icon("right"), "data-next", "primary")}${!chapter ? link("Test a $1 change " + icon("out"), "terms") : openBtn(second + icon("out"), key)}</div>
      </div>
      <button data-open="seat-0" class="marker" aria-label="Inspect ${focus}’s seat"><i aria-hidden="true"></i><span>${focus}${c.pending ? "’s offer" : "’s seat"}</span></button>
     </div>
     <div class="track frame" role="group" aria-label="Replay controls"><div class="reel">${rail}</div><div class="arrows">${arrow("left", -1, "Previous")}${chapter === 5 ? button(icon("reset"), 'data-go="0" aria-label="Restart replay"', "transport") : arrow("right", 1, "Next")}</div></div>
    </section>`;
  const content = `${scene}<section class="ledger">
   <div class="sectionhead">${label("The review panel")}${openBtn("Ledger " + nk(e.ledger) + icon("out"), id)}</div>
   <div class="cast"><h2>Civic Archive</h2><div>${players}</div></div>
   <div class="sectionhead">${label("All proposals")}${link("Try the matching lab " + icon("right"), "matches")}</div>
   ${overview}
   <div class="after">${link("Inspect every call " + icon("out"), "log")}${link("Run your own round " + icon("right"), "live")}</div>
   </section>${documentsDesk.capsule()}${documentsDesk.research()}`;
  main.innerHTML = content;
}
function motif(i) {
  return (
    '<svg aria-hidden="true" viewBox="0 0 32 32">' +
    [
      '<path d="M6 25V14a10 10 0 0 1 20 0v11m-16 0V14a6 6 0 0 1 12 0v11m-8 0V14a2 2 0 0 1 4 0v11"/>',
      '<path d="M16 27V6m0 18C4 22 5 13 5 13q11 1 11 11Zm0-6Q16 6 27 6q0 11-11 12Z"/>',
      '<path d="M5 9l7-4 8 4 7-4v18l-7 4-8-4-7 4ZM12 5v18m8-14v18"/>',
    ][i] +
    "</svg>"
  );
}
function caseStatus(a, e) {
  if (a.finalized) return tag("Recorded", "green");
  if (a.pending) return tag("Offer open", "amber");
  if (!a.ready) return tag(count(a) ? "In review" : "Awaiting votes");
  return tag(
    e.ledger < a.ready ? "Review window" : "Ready to record",
    "purple",
  );
}

function matches() {
  const greedy = assignment(masks, false),
    best = assignment(masks, true),
    defaultSet = masks.join() == p.masks.join();
  main.innerHTML =
    heading(
      "Matching lab · editable example",
      "Who gets <em>the next seat?</em>",
      "Three grants need a reviewer. Each alternate can take one seat. Change who’s eligible and see which assignments keep the most decisions moving.",
    ) +
    '<div class="lab"><section class="paper"><div class="sectionhead"><h2>Eligible reviewers</h2>' +
    button(icon("reset") + " Reset", "data-reset") +
    '</div><div class="matrix"><span></span>' +
    p.names
      .slice(3)
      .map((n) => "<b>" + n + "</b>")
      .join("") +
    p.grants
      .map(
        (n, i) =>
          "<strong>" +
          n +
          "</strong>" +
          [0, 1, 2]
            .map((j) =>
              button(
                icon("yes"),
                'data-cell="' +
                  i +
                  j +
                  '" aria-label="' +
                  p.names[3 + j] +
                  " eligible for " +
                  n +
                  '" aria-pressed="' +
                  !!(masks[i] & (1 << j)) +
                  '"',
                "cell",
              ),
            )
            .join(""),
      )
      .join("") +
    '</div><p class="hint">A check means eligible. Ties follow grant order, then Dee, Eli and Flo. Accepted seats stay fixed during a rematch.</p></section>' +
    '<section class="paper output"><div class="sectionhead"><h2>Coverage</h2>' +
    tag(defaultSet ? "Recorded inputs" : "Custom inputs", "purple") +
    '</div><div class="compare"><span></span><b>First eligible</b><b>NextSeat</b>' +
    p.grants
      .map(
        (n, i) =>
          "<strong>" +
          n +
          "</strong>" +
          [greedy, best]
            .map(
              (a) =>
                '<span class="' +
                (a.best[i] === 3 ? "blank" : "") +
                '">' +
                (p.names[a.best[i] + 3] || "Vacant") +
                "</span>",
            )
            .join(""),
      )
      .join("") +
    "<strong>Seats filled</strong><b>" +
    greedy.score +
    "</b><b>" +
    best.score +
    '</b></div><p class="hint">' +
    (best.score === 3
      ? best.score > greedy.score
        ? "Planning all three offers together fills every seat."
        : "Both methods fill all three seats with these rules."
      : "Even the best assignment leaves " +
        (3 - best.score) +
        " open. Vacancies block those awards.") +
    "</p></section></div>" +
    '<div class="sim"><div><h3>Check this exact configuration</h3><p id="match-result" role="status">' +
    (matchMessage ||
      "The preview runs locally. Ask the deployed panel to calculate the same offers on Stellar Testnet.") +
    "</p></div>" +
    button("Check on Testnet " + icon("right"), "data-match", "primary") +
    "</div>" +
    '<div class="note">' +
    label("Why this matters") +
    "<h2>Of 512 eligibility grids, 247 can fill every seat.</h2><p>Choosing the first eligible name in proposal order fills all three in 168 cases. NextSeat finds all 247. That’s a coverage test for this exact size of panel. Real programs may have different constraints.</p>" +
    openBtn("Where these numbers come from " + icon("out"), "research") +
    "</div>";
}
function registry() {
  main.innerHTML =
    heading(
      "Award registry · completed round",
      "Every decision <em>has a receipt.</em>",
      "These are the final records for all three example grants. The registry checks the panel before recording an award, and refuses a second entry for the same proposal.",
    ) +
    '<div class="registry-check">' +
    openBtn(icon("file") + " Check a saved receipt", "audit", "outline") +
    link("Verify exact terms " + icon("right"), "terms", "primary") +
    '</div><section class="awards">' +
    p.awards
      .map((c, i) => {
        const e = by(["record-archive", "record-garden", "record-atlas"][i]);
        return (
          '<article class="award paper"><div class="sectionhead"><span class="stamp t' +
          i +
          '">' +
          motif(i) +
          "</span>" +
          label("Award " + num(i + 1)) +
          "</div><h2>" +
          p.grants[i] +
          "</h2><dl><dt>Approved by</dt><dd>" +
          names(c) +
          "</dd><dt>Revision</dt><dd>" +
          c.rev +
          "</dd><dt>Ledger</dt><dd>" +
          nk(e.ledger) +
          "</dd></dl>" +
          link("Open receipt " + icon("right"), "registry/" + i, "outline") +
          "</article>"
        );
      })
      .join("") +
    '</section><div class="note">' +
    label("Once per grant") +
    "<h2>What happens if someone tries again?</h2><p>A second attempt to register Civic Archive returned contract error #15. The original award stayed intact.</p>" +
    openBtn("Inspect the refused attempt " + icon("out"), "replay") +
    "</div>";
}
const setupNames = {
  fund: "Fund six reviewer accounts",
  "upload-panel": "Upload panel code",
  "deploy-panel": "Create the panel",
  "upload-registry": "Upload registry code",
  "deploy-registry": "Bind the registry to the panel",
};
const entries = () => [...p.setup, ...p.steps],
  signed = () => entries().filter((e) => e.tx);
function log() {
  const list = entries().filter(
    (e) => filter === "all" || (filter === "tx" ? e.tx : !e.tx),
  );
  main.innerHTML =
    heading(
      "Evidence · Stellar Testnet",
      "Follow <em>every call.</em>",
      signed().length +
        " signed transactions succeeded. " +
        (entries().length - signed().length) +
        " invalid calls were rejected in Testnet simulation before broadcast. Select a row to inspect the original evidence.",
    ) +
    '<div class="toolbar">' +
    link("Check the $12,500 decision " + icon("right"), "terms", "outline") +
    openBtn("View contracts " + icon("out"), "network", "outline") +
    button("Download proof " + icon("file"), "data-export", "outline") +
    link("Start a live round " + icon("right"), "live", "primary") +
    openBtn("Local runner", "run", "text") +
    '</div><div class="tabs">' +
    [
      ["all", "All calls"],
      ["tx", "Transactions"],
      ["sim", "Rejected simulations"],
    ]
      .map(([k, t]) =>
        button(
          t,
          'data-filter="' + k + '" aria-pressed="' + (filter === k) + '"',
          "filter",
        ),
      )
      .join("") +
    '</div><div class="events">' +
    list
      .map((e) =>
        openBtn(
          '<span class="eventnum">' +
            num(entries().indexOf(e) + 1) +
            "</span><strong>" +
            (e.label || setupNames[e.id]) +
            "</strong><span>" +
            nk(e.ledger) +
            "</span>" +
            tag(
              e.tx ? "Confirmed" : "Refused · #" + e.code,
              e.tx ? "green" : "amber",
            ) +
            icon("more"),
          e.id,
          "event",
        ),
      )
      .join("") +
    "</div>";
}

function show(title, html) {
  $("#detail").textContent = title;
  article.innerHTML = html;
  if (!drawer.open) drawer.showModal();
  drawer.scrollTop = 0;
  drawer.querySelector("[data-close]").focus({ preventScroll: true });
}
function details(i, receipt) {
  const e = receipt
      ? by(["record-archive", "record-garden", "record-atlas"][i])
      : here(),
    c = e.states[i];

  const events = p.steps.filter(
    (x, j) =>
      x.tx &&
      x.ledger <= e.ledger &&
      (x.i === i ||
        x.states[i].rev !== p.steps[Math.max(0, j - 1)].states[i].rev),
  );
  const owner = p.names[c.rank];
  const explanation = c.finalized
    ? "The registry sealed this decision with two valid votes. The record authorizes no transfer."
    : c.pending
      ? "The offer to " +
        owner +
        " is still open. The registry cannot record this grant."
      : c.ready
        ? "Two votes are present. The registry can seal the result from ledger " +
          nk(c.ready) +
          " if the panel holds."
        : "The panel needs two approvals before this decision can be recorded.";
  const rows = events
    .map((x) =>
      openBtn(
        "<span>" +
          (x.i !== i
            ? "Offer moved to " + p.names[x.states[i].rank]
            : x.label) +
          "</span>" +
          icon("more"),
        x.id,
        "item",
      ),
    )
    .join("");
  show(
    receipt ? "Applicant receipt" : "Proposal · " + num(i + 1),
    '<span class="stamp t' +
      i +
      '">' +
      motif(i) +
      "</span><h2>" +
      p.grants[i] +
      "</h2>" +
      caseStatus(c, e) +
      "<p>" +
      explanation +
      "</p><dl><dt>Seat 01</dt><dd>" +
      owner +
      (c.pending ? " · offered" : "") +
      "</dd><dt>Approved by</dt><dd>" +
      (names(c) || "No one yet") +
      "</dd><dt>Revision</dt><dd>" +
      c.rev +
      "</dd><dt>As of ledger</dt><dd>" +
      nk(e.ledger) +
      "</dd></dl>" +
      (receipt
        ? button(
            "Verify this award " + icon("yes"),
            'data-direct="' + i + '"',
            "primary",
          ) +
          '<div role="status" id="audit-status"></div>' +
          openBtn(
            "Inspect award transaction " + icon("right"),
            e.id,
            "outline",
          ) +
          button(
            "Save receipt " + icon("file"),
            'data-receipt="' + i + '"',
            "outline",
          )
        : "") +
      "<h3>Decision history</h3>" +
      rows +
      addr("Motion · SHA-256 of grant name", c.motion) +
      (receipt ? addr("Award registry", p.registry) : "") +
      '<p class="hint">Each line opens its own transaction. A vote cast before a recusal stays in the history, even when it no longer counts.</p>',
  );
}
function seat(i) {
  const e = here(),
    c = e.states[0],
    rank = i || c.rank,
    n = p.names[rank],
    waiting = !i && c.pending;
  show(
    "Civic Archive · Seat " + num(i + 1),
    label(
      i
        ? "Fixed reviewer"
        : waiting
          ? "Pending alternate"
          : rank
            ? "Seated alternate"
            : "Original reviewer",
    ) +
      "<h2>" +
      n +
      "</h2>" +
      tag(
        voter(c, i) ? "Signed" : waiting ? "Offer open" : "No vote",
        voter(c, i) ? "green" : "",
      ) +
      "<p>" +
      (waiting
        ? n +
          " can accept or decline this offer before ledger " +
          nk(c.deadline) +
          ". A new vacancy may change the offer in the meantime."
        : (i
            ? "This seat stays with " + n + " for the whole round. "
            : "This is the replaceable seat. ") +
          (voter(c, i)
            ? n + "’s approval counts toward the two required votes."
            : n + " has not voted on Civic Archive.")) +
      "</p>" +
      addr("Reviewer account", p.order[rank]) +
      openBtn(
        "See the decision history " + icon("right"),
        "grant-0",
        "outline",
      ),
  );
}
const reasons = {
  skip: "Flo wasn’t offered this seat. Only Dee could accept the offer at this point.",
  stale:
    "Ari submitted revision 0 after the seat had changed. The contract rejected the outdated request before counting any vote.",
  "wrong-offer":
    "Dee had an earlier offer. The current offer belongs to Eli, so even using the new revision does not let Dee accept.",
  "blocked-record":
    "Ari’s vote is gone and Dee hasn’t accepted. The registry asks the panel to seal this decision. The panel refuses while the seat is pending.",
  "no-quorum":
    "Eli accepted the seat, but hasn’t voted yet. Bea’s approval alone cannot authorize the award.",
  challenge:
    "The threshold is met. The review window is still open, so the registry refuses to seal the result.",
  replay:
    "The registry already holds an award for Civic Archive. A second call cannot overwrite the first.",
};
function inspect(e) {
  const txt = e.label || setupNames[e.id],
    reject = !e.tx;
  const c = e.states?.[e.i],
    related = { "blocked-record": "skip", stale: "wrong-offer" }[e.id];
  show(
    reject ? "Refused · Testnet simulation" : "Signed Testnet transaction",
    tag(
      reject ? "Error #" + e.code + " · " + e.error : "Confirmed",
      reject ? "amber" : "green",
    ) +
      "<h2>" +
      txt +
      "</h2>" +
      (reject
        ? "<p>" +
          reasons[e.id] +
          '</p><p class="hint">Stellar Testnet simulated this call. It was never signed or sent for inclusion. The three panel states were unchanged on readback.</p>'
        : "") +
      "<dl><dt>" +
      (reject ? "Simulated at" : "Included at") +
      "</dt><dd>Ledger " +
      nk(e.ledger) +
      "</dd>" +
      (c
        ? "<dt>Proposal</dt><dd>" +
          p.grants[e.i] +
          "</dd><dt>Contract call</dt><dd><code>" +
          (e.fn === "record" ? "registry" : "panel") +
          "." +
          e.fn +
          "</code></dd><dt>Requested revision</dt><dd>" +
          e.rev +
          "</dd><dt>State revision</dt><dd>" +
          c.rev +
          "</dd><dt>Valid votes</dt><dd>" +
          (names(c) || "None") +
          "</dd>" +
          (c.ready ? "<dt>Review ends</dt><dd>" + nk(c.ready) + "</dd>" : "")
        : "") +
      "</dl>" +
      (reject
        ? related
          ? openBtn(
              (related === "skip"
                ? "Try skipping Dee"
                : "Try Dee’s old offer") +
                " " +
                icon("right"),
              related,
              "outline",
            )
          : ""
        : addr("Transaction hash", e.tx) +
          explorer(e.tx, "Open in Stellar Expert") +
          '<div class="check">' +
          button(
            (checkedTx.has(e.tx)
              ? "Recheck this transaction"
              : "Check with Stellar Horizon") +
              " " +
              icon("right"),
            'data-verify="' + e.id + '"',
            "primary",
          ) +
          '<p id="verify-result" role="status">' +
          (checkedTx.has(e.tx)
            ? "Horizon matched this transaction and ledger."
            : "Compare the hash, result and ledger with public Testnet data.") +
          "</p></div>") +
      (e.source ? addr(reject ? "Simulated source" : "Signer", e.source) : "") +
      '<a class="outside" target="_blank" rel="noopener" href="' +
      (p === base ? "data/" : "/api/runs/" + p.run + "/") +
      "evidence/" +
      e.id +
      '.json">Raw evidence · JSON ' +
      icon("out") +
      "</a>",
  );
}
function network() {
  show(
    "Replay contracts",
    label("Stellar Testnet · protocol " + p.protocol) +
      "<h2>Two contracts.<br>One decision.</h2><p>This panel controls who can vote. The award registry asks that exact panel to seal a grant before writing a receipt.</p>" +
      ["panel", "registry"]
        .map(
          (k) =>
            addr(k === "panel" ? "Review panel" : "Award registry", p[k]) +
            explorer(p[k], "Inspect " + k, "contract"),
        )
        .join("") +
      "<h3>Replay source</h3><p>" +
      (p === base ? "Bundled run" : "New local run") +
      " · ledgers " +
      nk(p.setup[0].ledger) +
      " – " +
      nk(p.steps.at(-1).ledger) +
      ". All reviewers are disposable accounts. Testnet history can expire or reset.</p>" +
      link("Operate a live round " + icon("right"), "live", "primary") +
      link("All evidence " + icon("more"), "log", "outline") +
      (p !== base ? button("Restore bundled run", "data-restore") : ""),
  );
}
function openDetail(k) {
  if (k.startsWith("seat-")) return seat(+k.at(-1));
  if (k.startsWith("grant-")) return details(+k.at(-1), false);
  if (k === "network") return network();
  if (k === "run") return runView();
  if (k === "audit") return auditForm(0);
  if (k === "about")
    return show(
      "About NextSeat",
      label("How the replay works") +
        "<h2>Follow the deciding vote.</h2><p>NextSeat gives grant applicants a record of who could decide their proposal after a conflict. You’re stepping through a completed Stellar Testnet round with example grants and reviewers.</p><h3>01 · Withdraw</h3><p>Only the first seat can change in this version. When its reviewer leaves, their vote disappears from that proposal alone.</p><h3>02 · Reassign</h3><p>Each alternate can cover one decision. The panel calculates the most seats it can fill, using eligibility set at deployment. It cannot verify an undisclosed conflict.</p><h3>03 · Record</h3><p>Two approvals and a six-ledger wait unlock an award record. No funds move. Replay controls never submit a transaction.</p>" +
        link(
          "Try your own assignments " + icon("right"),
          "matches",
          "outline",
        ) +
        openBtn("See the evidence behind it " + icon("out"), "research"),
    );
  if (k === "research")
    return show(
      "Research notes",
      '<h2>Why these rules?</h2><p>The Zcash Foundation documented a grant committee vacancy. Its sixth-ranked candidate declined and the seventh accepted. NextSeat explores a separate question. What should happen to a vote that was already cast?</p><a class="outside" rel="noopener" target="_blank" href="https://zfnd.org/moving-forward-addressing-the-zomgs-seat-vacancy/">Read the foundation’s account ' +
        icon("out") +
        "</a><h3>Testing every combination</h3><p>Nine eligibility switches give 512 grids. An independent enumerator checked every grid against the planner’s assignments. A centralized optimizer can achieve the same coverage. Here the registry can enforce the result across organizations.</p><h3>Limits</h3><p>Only open offers can move. An accepted assignment can reduce future coverage. These examples establish technical behavior. No real grant program or reviewer took part.</p>",
    );
  const e = entries().find((x) => x.id === k);
  if (e) inspect(e);
}
async function json(url, options = {}) {
  const ctl = new AbortController(),
    timer = setTimeout(() => ctl.abort(), 16000);
  try {
    const r = await fetch(url, {
      ...options,
      cache: "no-store",
      signal: ctl.signal,
    });
    if (!r.ok) throw new Error(String(r.status));
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}
async function verify(btn) {
  const result = $("#verify-result"),
    e =
      by(btn.dataset.verify) ||
      p.setup.find((x) => x.id === btn.dataset.verify);
  result.textContent = "Checking the public ledger…";
  btn.disabled = true;
  try {
    const data = await json(
      "https://horizon-testnet.stellar.org/transactions/" + e.tx,
    );
    if (
      data.hash !== e.tx ||
      !data.successful ||
      Number(data.ledger) !== e.ledger
    ) {
      result.textContent =
        "Mismatch. The public record disagrees with the saved receipt.";
      return;
    }
    checkedTx.add(e.tx);
    result.textContent =
      "Verified by Horizon · successful at ledger " + nk(e.ledger) + ".";
  } catch (err) {
    result.textContent =
      "Couldn’t confirm with Horizon. Check your connection or use the offline verifier. Testnet history may have expired.";
  } finally {
    btn.disabled = false;
  }
}
async function match(btn) {
  const target = $("#match-result"),
    version = ++matchId,
    preview = p.preview,
    local = assignment(masks, true).best;
  btn.disabled = true;
  target.textContent = "Simulating panel.plan on Stellar Testnet…";
  try {
    const body = Uint8Array.from(atob(preview.xdr), (c) => c.charCodeAt(0)),
      u = new DataView(body.buffer);
    masks.forEach((m, i) => u.setUint32(preview.offsets[i], m));
    const transaction = btoa(String.fromCharCode(...body));
    const data = await json("https://soroban-testnet.stellar.org", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "simulateTransaction",
        params: { transaction },
      }),
    });
    const bytes = Uint8Array.from(atob(data.result.results[0].xdr), (c) =>
        c.charCodeAt(0),
      ),
      view = new DataView(bytes.buffer);
    if (
      bytes.length !== 36 ||
      ![16, 1, 3, 3, null, 3, null, 3, null].every(
        (n, i) => n === null || view.getUint32(i * 4) === n,
      )
    )
      throw new Error("Unexpected response");
    const remote = [16, 24, 32].map((i) => view.getUint32(i));
    if (version !== matchId) return;
    target.textContent = matchMessage =
      remote.join() === local.join()
        ? "Testnet simulation matched · ledger " +
          nk(data.result.latestLedger) +
          " · " +
          remote.map((i) => p.names[3 + i] || "Vacant").join(" / ") +
          ". No transaction sent."
        : "Mismatch. The deployed panel returned a different assignment.";
  } catch {
    if (version === matchId)
      target.textContent = matchMessage =
        "No live result. The local preview still works. Check connectivity or start a fresh round if Testnet has reset.";
  } finally {
    btn.disabled = false;
  }
}

// The local JSON file never leaves the browser. Only the selected round's
// prebuilt, unsigned award lookup and confirmed transaction hash go online.

function auditForm(i) {
  show(
    "Check a saved receipt",
    "<h2>Does the receipt hold up?</h2><p>Choose a NextSeat receipt from this round. The comparison stays on your device. Only the public award query and transaction ID go to Stellar.</p>" +
      '<label class="pick">Choose receipt · JSON<input id="receipt-file" type="file" accept=".json,application/json"></label>' +
      '<p class="hint">Or use a sample from this round</p>' +
      button("Original receipt", 'data-sample="' + i + '"', "outline") +
      button(
        "Copy with Ari’s name restored",
        'data-edited="' + i + '"',
        "outline",
      ) +
      '<div id="audit-status" role="status"></div>',
  );
}

async function audit(object, element, proof = p) {
  const i = proof.grants.indexOf(object?.grant);
  const result = (text, state = "") => {
    element.className = "readback " + state;
    element.textContent = text;
  };
  if (
    !object ||
    !Number.isInteger(i) ||
    i < 0 ||
    object.registry !== proof.registry ||
    object.panel !== proof.panel ||
    object.network !== proof.network
  ) {
    result(
      "This file does not identify a grant in the current Testnet round. Check the grant name and contract IDs.",
      "bad",
    );
    return;
  }
  const expected = receipt(i, proof),
    e = expected.record;
  const valid = same(object, expected);
  const mismatch = !same(object.award, expected.award)
    ? "award state"
    : !same(object.record, e)
      ? "transaction details"
      : "reviewer list or file structure";
  result(
    valid
      ? "Saved fields match. Reading the live registry…"
      : "The " + mismatch + " differs. Checking the original on Stellar…",
  );
  try {
    const query = proof.preview.awards[i];
    const [data, horizon] = await Promise.all([
      json("https://soroban-testnet.stellar.org", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "simulateTransaction",
          params: { transaction: query.query },
        }),
      }),
      json("https://horizon-testnet.stellar.org/transactions/" + e.tx),
    ]);
    if (!data.result?.results?.[0]?.xdr) throw Error("No public record");
    if (
      data.result.results[0].xdr !== query.expected ||
      horizon.hash !== e.tx ||
      !horizon.successful ||
      Number(horizon.ledger) !== e.ledger
    ) {
      result(
        "The live result differs from the current round. Do not rely on this receipt.",
        "bad",
      );
      return;
    }
    checkedTx.add(e.tx);
    const status = valid
      ? "Verified on Stellar Testnet."
      : "Mismatch in " +
        mismatch +
        ". This copy does not match the recorded decision.";
    result(
      status +
        " " +
        proof.grants[i] +
        " · " +
        names(expected.award) +
        " · revision " +
        expected.award.rev +
        ". Award at ledger " +
        nk(e.ledger) +
        ". Registry checked at " +
        nk(data.result.latestLedger) +
        ".",
      valid ? "ok" : "bad",
    );
  } catch {
    result(
      (valid ? "Local fields match." : "Mismatch in " + mismatch + ".") +
        " Live confirmation unavailable. Check connectivity or Testnet retention.",
      valid ? "" : "bad",
    );
  }
}
function auditTarget() {
  const div = document.createElement("div");
  $("#audit-status").replaceChildren(div);
  return div;
}
document.addEventListener("change", async (evt) => {
  if (evt.target.id !== "receipt-file") return;
  const file = evt.target.files[0];
  if (!file) return;
  const output = auditTarget();
  try {
    if (file.size > 32768) throw Error("Too large");
    await audit(JSON.parse(await file.text()), output, evt.target.round || p);
  } catch {
    output.textContent =
      "Choose an unmodified NextSeat receipt in JSON format, up to 32 KB.";
  }
  evt.target.value = "";
});

function toast(msg) {
  (drawer.open ? drawer : document.body).append($("#toast"));
  clearTimeout(toastId);
  $("#toast").textContent = msg;
  $("#toast").className = "visible";
  toastId = setTimeout(() => ($("#toast").className = ""), 3200);
}
function save(content, file) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(content, null, 2)], { type: "application/json" }),
  );
  a.download = file + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function runView() {
  const busy = server.phase === "working",
    done = server.phase === "done";
  show(
    "New Testnet run",
    "<h2>Start a fresh round.</h2><p>The local runner creates disposable accounts, publishes two contracts and repeats this example on public Stellar Testnet. Allow several minutes. Only free Testnet assets are used.</p>" +
      (!server.enabled
        ? "<h3>Enable local signing</h3><p>From the project folder, run these commands in a terminal. Open the local address printed by the server, then choose Evidence → New Testnet run.</p><pre>python -m pip install -r stellar/requirements.txt\npython serve.py --enable-testnet</pre><p>The portable replay can check live results without signing access.</p>"
        : '<div id="live">' +
          (busy
            ? progress()
            : (done
                ? "<p>All three awards recorded. You can now inspect your new results.</p>" +
                  button(
                    "Open new replay " + icon("right"),
                    "data-load",
                    "primary",
                  )
                : "<p>" +
                  (server.phase === "error"
                    ? "The run stopped before completion. Check the local terminal and Testnet connection."
                    : "No private keys are saved. Starting a run publishes Testnet transactions.") +
                  "</p>") +
              button(
                "Publish a fresh Testnet run",
                "data-publish",
                done ? "outline" : "primary",
              )) +
          "</div>"),
  );
}
function progress() {
  return (
    '<h3>Running on Testnet</h3><progress value="' +
    server.count +
    '" max="29"></progress><p>' +
    server.count +
    " of 29 checks complete. Keep the local server running.</p>"
  );
}
async function refresh() {
  if (!/^https?:$/.test(location.protocol) || location.hostname !== "127.0.0.1")
    return;
  clearTimeout(pollTimer);
  try {
    const old = server.phase;
    server = await json("/api/status");
    if ($("#live") && drawer.open) {
      if (server.phase === "working") $("#live").innerHTML = progress();
      else if (old !== server.phase) runView();
    }
    if (server.phase === "working") pollTimer = setTimeout(refresh, 3000);
    if (old === "working" && server.phase === "done")
      toast("Fresh round complete. Open it from Evidence.");
  } catch {
    if (server.phase === "working") {
      if ($("#live")) $("#live").textContent = "Waiting for the local server…";
      pollTimer = setTimeout(refresh, 5000);
    }
  }
}
function loadRun(proof) {
  p = proof;
  chapter = 0;
  masks = [...p.masks];
  matchMessage = "";
  matchId++;
  drawer.close();
  location.hash = "room";
  route();
  toast(
    p === base ? "Bundled round restored" : "Your new Testnet round is loaded",
  );
}
function route() {
  const [, key] = location.hash.split("/");
  page = location.hash.slice(1).split("/")[0] || "room";
  if (
    ![
      "room",
      "live",
      "matches",
      "registry",
      "log",
      "terms",
      "reviewer",
      "local",
    ].includes(page)
  )
    page = "room";
  if (drawer.open) drawer.close();
  if (sheet.open) sheet.close();
  document.body.dataset.page = page;
  document
    .querySelectorAll("nav a")
    .forEach((a) =>
      a.hash === "#" + (page === "local" || page === "reviewer" ? "live" : page)
        ? a.setAttribute("aria-current", "page")
        : a.removeAttribute("aria-current"),
    );
  ({
    room,
    live: studio.launch,
    reviewer: studio.launch,
    local: liveRoom,
    matches,
    registry,
    log,
    terms: documentsDesk.testing,
  })[page]();
  window.scrollTo(0, 0);
  if (page === "registry" && /^[012]$/.test(key)) details(+key, true);
}
function go(n) {
  if (n < 0 || n >= steps.length) return;
  chapter = n;
  room();
  if (innerWidth <= 800 && main.getBoundingClientRect().top < 0)
    window.scrollTo(0, 0);
  $("#announce").textContent = steps[n].slice(2, 5).join(" ");
}
document.addEventListener("click", async (evt) => {
  if (
    evt.target === drawer &&
    evt.clientX < drawer.getBoundingClientRect().left
  )
    return drawer.close();
  const b = evt.target.closest("button,a");
  if (!b) return;
  const d = b.dataset;
  if (b.classList.contains("skip")) {
    evt.preventDefault();
    main.focus();
    return;
  }
  if (b.tagName === "A" && b.hash && b.hash === location.hash) {
    evt.preventDefault();
    route();
    return;
  }
  if ("close" in d) return drawer.close();
  if (d.open) return openDetail(d.open);
  if ("go" in d) {
    const index = [...document.querySelectorAll("[data-go]")].indexOf(b);
    go(+d.go);
    const el = document.querySelectorAll("[data-go]")[index];
    (el.disabled ? $(".scene.active") : el).focus({ preventScroll: true });
    return;
  }
  if ("next" in d) {
    if (chapter === 5) location.hash = "registry";
    else {
      go(chapter + 1);
      $("[data-next]").focus({ preventScroll: true });
    }
    return;
  }
  if ("cell" in d || "reset" in d) {
    matchId++;
    matchMessage = "";
    if (d.cell) masks[+d.cell[0]] ^= 1 << +d.cell[1];
    else masks = [...p.masks];
    matches();
    $(d.cell ? '[data-cell="' + d.cell + '"]' : "[data-reset]").focus({
      preventScroll: true,
    });
    return;
  }
  if (d.filter) {
    filter = d.filter;
    log();
    $('[data-filter="' + filter + '"]').focus({ preventScroll: true });
    return;
  }
  if (d.copy) {
    try {
      await navigator.clipboard.writeText(d.copy);
      toast("Copied");
    } catch {
      const r = document.createRange();
      r.selectNodeContents(b.previousElementSibling);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(r);
      toast("Selected. Copy with your device controls.");
    }
    return;
  }
  if (d.verify) return verify(b);
  if ("match" in d) return match(b);
  if ("export" in d) {
    const { preview, run, ...proof } = p;
    return save(proof, "nextseat-proof");
  }
  if (d.receipt) {
    const i = +d.receipt;
    return save(
      receipt(i, p),
      "nextseat-" + p.grants[i].toLowerCase().replace(" ", "-"),
    );
  }
  if ("direct" in d || "sample" in d || "edited" in d) {
    const i = Number(d.direct ?? d.sample ?? d.edited),
      copy = structuredClone(receipt(i, p));
    if ("edited" in d) copy.award.rank = 0;
    return audit(copy, auditTarget());
  }
  if ("restore" in d) return loadRun(base);
  if ("publish" in d) {
    b.disabled = true;
    try {
      server = await json("/api/runs", {
        method: "POST",
        headers: { "X-NextSeat": server.token },
      });
      if (drawer.open) runView();
      refresh();
    } catch {
      b.disabled = false;
      toast("Could not start the run. Check the local server.");
      refresh();
    }
    return;
  }
  if ("load" in d) {
    try {
      const run = server.run;
      const next = await json("/api/runs/" + run + "/proof.json");
      next.run = run;
      loadRun(next);
    } catch {
      toast("Could not load the new run.");
    }
  }
});
drawer.addEventListener("close", () => {
  if (!drawer.open) {
    document.body.append($("#toast"));
  }
  if (!drawer.open && /^#registry\/[012]$/.test(location.hash))
    history.replaceState(null, "", "#registry");
});
window.addEventListener("hashchange", route);
route();
refresh();
