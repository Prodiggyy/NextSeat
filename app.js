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
    .join(" and ");
const steps = [
  [
    "ari-garden",
    "The problem",
    "Replace a reviewer.",
    "Keep the other votes.",
    "Earlier three-grant replay. Ari and Bea vote to give Civic Archive a grant. Then Ari says, “I work there.” That’s a conflict of interest. NextSeat removes Ari’s vote and keeps Bea’s.",
    "Remove Ari’s vote",
    "How it works",
    "about",
  ],
  [
    "leave-archive",
    "Ari steps aside",
    "Only Bea’s vote",
    "still counts.",
    "In this demo, a grant needs two yes votes. NextSeat invites Dee to replace Ari. Before Dee accepts, Ari steps aside from two more grant reviews.",
    "See all replacements",
    "Why can’t it pass yet?",
    "blocked-record",
  ],
  [
    "leave-atlas",
    "Replacements",
    "Why invite Eli",
    "instead of Dee?",
    "Each replacement can review just one grant. Only Dee and Flo qualify for the other two grants. NextSeat invites Eli to review Civic Archive so all three grants have a reviewer available.",
    "Accept as Eli",
    "Can Dee still accept?",
    "wrong-offer",
  ],
  [
    "accept-archive",
    "Eli joins",
    "Eli still needs",
    "to vote.",
    "Eli agreed to review Civic Archive. That doesn’t count as a yes vote. So far, only Bea has voted to fund it.",
    "Vote yes as Eli",
    "Is one vote enough?",
    "no-quorum",
  ],
  [
    "approve-archive",
    "Two yes votes",
    "Bea and Eli",
    "both voted yes.",
    "Civic Archive has the two votes it needs. There’s a short wait so Eli can still report a conflict and step aside before the decision becomes final.",
    "See the final decision",
    "Why wait?",
    "challenge",
  ],
  [
    "record-archive",
    "Final decision",
    "Civic Archive",
    "gets approval.",
    "Bea and Eli approved the grant. Anyone can check their votes on Stellar Testnet, a public network for testing. No money was sent.",
    "View all decisions",
    "Can it pass twice?",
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
  if (c.finalized) return "Grant approved by " + s;
  if (c.pending)
    return s
      ? s + " voted yes. A replacement must still accept."
      : "Waiting for a replacement to accept";
  if (c.rank === 6) return "No replacement is available";
  if (!s) return "Two yes votes are needed";
  return (
    s + " voted yes." + (count(c) === 1 ? " One more yes vote is needed." : "")
  );
}
function autograph(name) {
  return (
    '<span class="autograph" aria-label="Yes vote from ' +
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
  const [id, , title, end, copy, cta, second, key] = steps[chapter],
    e = here(),
    c = e.states[0];
  const chapters = steps.map((step) => step[1]);
  const line = (t) =>
    `<span class="roll"><span>${t.replace(/\.$/, "<b>.</b>")}</span></span>`;
  const position = chapter < 2 ? "first" : chapter < 4 ? "second" : "third";
  const rail = chapters
    .map((name, i) =>
      button(
        "",
        `data-go="${i}" aria-label="${name}" title="${name}" ${chapter === i ? 'aria-current="step"' : ""}`,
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
        `<span>${p.names[rank]}</span><small>${!j && c.pending ? "Invited" : voter(c, j) ? "Voted yes" : c.finalized ? "Didn’t vote" : "Hasn’t voted"}</small>${icon("out")}`,
        "seat-" + j,
        "player",
      ),
    )
    .join("");
  const overview = e.states
    .map((a, i) => {
      const v = names(a);
      const text = a.finalized
        ? `Approved by ${v}`
        : a.pending
          ? `Waiting for ${p.names[a.rank]} to accept${v ? " · " + v + " voted yes" : ""}`
          : v
            ? `${v} voted yes`
            : "Waiting for the first vote";
      return openBtn(
        `<strong>${p.grants[i]}</strong><span>${text}</span>${icon("out")}`,
        "grant-" + i,
        "entry",
      );
    })
    .join("");
  const scene = `<section aria-label="Fictional grant review on Stellar Testnet" class="feature" data-shot="${position}">
     <div class="poster frame">
      <div class="script">
        <h1>${line(title)} ${line(end)}</h1>
        <p>${copy}</p>
        <div class="playback">${button(cta + icon("right"), "data-next", "primary")}${openBtn(second + icon("out"), key)}</div>
      </div>
     </div>
     <div class="track frame" role="group" aria-label="Replay controls">
       ${arrow("left", -1, "Previous")}
       <div class="reel">${rail}</div>
       ${chapter === 5 ? button(icon("reset"), 'data-go="0" aria-label="Restart replay"', "transport") : arrow("right", 1, "Next")}
     </div>
    </section>`;
  const content = `${scene}<section class="ledger">
   <div class="sectionhead">${label("Who voted?")}${openBtn("View this step" + icon("out"), id)}</div>
   <div class="cast"><h2>Civic Archive</h2><div>${players}</div></div>
   <div class="sectionhead">${label("All three grants")}${link("Choose replacements " + icon("right"), "matches")}</div>
   ${overview}
   <div class="after">${link("View activity log " + icon("out"), "log")}${link("Run a review " + icon("right"), "live")}</div>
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
  if (a.pending) return tag("Waiting for a replacement", "amber");
  if (!a.ready) return tag(count(a) ? "In review" : "Awaiting votes");
  return tag(
    e.ledger < a.ready ? "Time to report a conflict" : "Ready to record",
    "purple",
  );
}

function matches() {
  const greedy = assignment(masks, false),
    best = assignment(masks, true),
    defaultSet = masks.join() == p.masks.join();
  main.innerHTML =
    heading(
      "Choose replacements",
      "Who can review each grant?",
      "Three grants each need a new reviewer. Each person can take only one grant. Check or uncheck names to see how many grants can get a reviewer.",
    ) +
    '<div class="lab"><section class="paper"><div class="sectionhead"><h2>Who can review?</h2>' +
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
    '</div><p class="hint">A check means that person can review the grant. If you start a new review, NextSeat uses the choices you make here.</p></section>' +
    '<section class="paper output"><div class="sectionhead"><h2>Who gets invited?</h2>' +
    tag(defaultSet ? "Example" : "Your choices", "purple") +
    '</div><div class="compare"><span></span><b>First available</b><b>NextSeat</b>' +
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
                (p.names[a.best[i] + 3] || "No reviewer") +
                "</span>",
            )
            .join(""),
      )
      .join("") +
    "<strong>Grants covered</strong><b>" +
    greedy.score +
    "</b><b>" +
    best.score +
    '</b></div><p class="hint">' +
    (best.score === 3
      ? best.score > greedy.score
        ? "NextSeat considers all three grants together. Choosing the first available person for each grant would leave at least one grant without a reviewer."
        : "Both methods find a reviewer for every grant."
      : (3 - best.score === 1
          ? "One grant still needs a reviewer."
          : 3 - best.score + " grants still need reviewers.") +
        " Allow more people to review those grants and try again.") +
    "</p></section></div>" +
    '<div class="sim"><div><h3>Check the result on Stellar</h3><p id="match-result" role="status">' +
    (matchMessage ||
      "Your browser calculated these invitations. Ask Stellar’s test network to check the same choices. No invitations will be sent.") +
    "</p></div>" +
    button("Check on Stellar " + icon("right"), "data-match", "primary") +
    "</div>" +
    '<div class="note">' +
    label("How we tested the matching rules") +
    "<h2>When can all three grants get a reviewer?</h2><p>We tested all 512 ways to check the nine boxes above. In 247 cases, it was possible to find a different reviewer for each grant. NextSeat found a solution in all 247. Taking the first available name for each grant worked in 168.</p>" +
    openBtn("How we checked the results " + icon("out"), "research") +
    "</div>";
}
function registry() {
  main.innerHTML =
    heading(
      "Earlier demo · Three grants",
      "Who approved each grant?",
      "Open a receipt to see who voted yes and check the decision on Stellar. These three demo receipts cover the grant names and votes. Use the separate $12,500 example to check a grant amount.",
    ) +
    '<div class="registry-check">' +
    openBtn(icon("file") + " Check a demo receipt", "audit", "outline") +
    link("Earlier $12,500 check " + icon("right"), "oldterms", "primary") +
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
          label("Grant " + num(i + 1)) +
          "</div><h2>" +
          p.grants[i] +
          "</h2><dl><dt>Approved by</dt><dd>" +
          names(c) +
          "</dd><dt>Reviewer list version</dt><dd>" +
          c.rev +
          "</dd><dt>Stellar ledger</dt><dd>" +
          nk(e.ledger) +
          "</dd></dl>" +
          link("Open receipt " + icon("right"), "registry/" + i, "outline") +
          "</article>"
        );
      })
      .join("") +
    '</section><div class="note">' +
    label("Duplicate check") +
    "<h2>Can the same grant be recorded twice?</h2><p>No. We tried to record Civic Archive again. Stellar’s test network rejected the duplicate in a simulation. The original decision stayed the same.</p>" +
    openBtn("See why it failed " + icon("out"), "replay") +
    "</div>";
}
const setupNames = {
  fund: "Give six reviewers test tokens",
  "upload-panel": "Upload the voting rules",
  "deploy-panel": "Set up the reviewers",
  "upload-registry": "Upload the rules for recording grants",
  "deploy-registry": "Connect the voting rules to the grant records",
};
// Display plain language without changing labels in the signed evidence files.
const activityTitle = (event) =>
  ({
    "ari-garden": "Ari also votes yes on Signal Garden",
    "leave-archive": "Ari leaves Civic Archive. Bea’s vote still counts.",
    "blocked-record": "Civic Archive cannot pass without a replacement",
    skip: "Flo tries to accept Dee’s invitation",
    "leave-atlas":
      "Ari leaves Open Atlas. Eli, Dee and Flo each get an invitation.",
    stale: "Ari tries to vote after leaving the review",
    "wrong-offer": "Dee tries to accept an invitation that now belongs to Eli",
    "accept-archive": "Eli agrees to review Civic Archive",
    "no-quorum": "One yes vote cannot approve Civic Archive",
    "approve-archive": "Eli votes yes on Civic Archive",
    challenge: "It’s too early to record the decision",
    "accept-garden": "Dee agrees to review Signal Garden",
    "accept-atlas": "Flo agrees to review Open Atlas",
    "record-archive": "NextSeat records the approval of Civic Archive",
    replay: "NextSeat blocks a second entry for Civic Archive",
    "record-garden": "NextSeat records the approval of Signal Garden",
    "record-atlas": "NextSeat records the approval of Open Atlas",
  })[event.id] ||
  event.label ||
  setupNames[event.id];
const entries = () => [...p.setup, ...p.steps],
  signed = () => entries().filter((e) => e.tx);
function log() {
  const list = entries().filter(
    (e) => filter === "all" || (filter === "tx" ? e.tx : !e.tx),
  );
  main.innerHTML =
    heading(
      "Earlier demo · Three grants",
      "What happened during the review?",
      signed().length +
        " actions were recorded on Stellar’s test network. " +
        (entries().length - signed().length) +
        " other attempts failed in simulation, so they were never submitted. Select any action to see what happened and why.",
    ) +
    '<div class="toolbar">' +
    link("Earlier $12,500 check " + icon("right"), "oldterms", "outline") +
    openBtn("View Stellar contracts " + icon("out"), "network", "outline") +
    button("Download activity " + icon("file"), "data-export", "outline") +
    link("Run a review " + icon("right"), "live", "primary") +
    openBtn("Run with Python", "run", "text") +
    '</div><div class="tabs">' +
    [
      ["all", "All actions"],
      ["tx", "Recorded"],
      ["sim", "Blocked in tests"],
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
            activityTitle(e) +
            "</strong><span>" +
            nk(e.ledger) +
            "</span>" +
            tag(
              e.tx ? "Confirmed" : "Blocked · #" + e.code,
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
    ? "Two reviewers voted yes. NextSeat recorded their decision on Stellar. No money was sent."
    : c.pending
      ? "NextSeat invited " +
        owner +
        " to review the grant. Until someone accepts, NextSeat cannot record a decision."
      : c.ready
        ? "Two reviewers voted yes. If both votes still count when Stellar reaches ledger " +
          nk(c.ready) +
          ", NextSeat can record the decision."
        : "Two reviewers must vote yes before NextSeat can record this grant.";
  const rows = events
    .map((x) =>
      openBtn(
        "<span>" +
          (x.i !== i
            ? "NextSeat invited " + p.names[x.states[i].rank]
            : activityTitle(x)) +
          "</span>" +
          icon("more"),
        x.id,
        "item",
      ),
    )
    .join("");
  show(
    receipt ? "Grant decision receipt" : "Proposal · " + num(i + 1),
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
      "</p><dl><dt>" +
      (c.pending
        ? "Invited reviewer"
        : c.rank
          ? "Replacement reviewer"
          : "Original reviewer") +
      "</dt><dd>" +
      owner +
      "</dd><dt>Approved by</dt><dd>" +
      (names(c) || "No one yet") +
      "</dd><dt>Reviewer list version</dt><dd>" +
      c.rev +
      "</dd><dt>As of ledger</dt><dd>" +
      nk(e.ledger) +
      "</dd></dl>" +
      (receipt
        ? button(
            "Check on Stellar " + icon("yes"),
            'data-direct="' + i + '"',
            "primary",
          ) +
          '<div role="status" id="audit-status"></div>' +
          openBtn(
            "View the recorded approval " + icon("right"),
            e.id,
            "outline",
          ) +
          button(
            "Download receipt " + icon("file"),
            'data-receipt="' + i + '"',
            "outline",
          )
        : "") +
      "<h3>Decision history</h3>" +
      rows +
      addr("Grant name fingerprint (SHA-256)", c.motion) +
      (receipt ? addr("Award registry", p.registry) : "") +
      '<p class="hint">Select an action to see its Stellar transaction. You can still see a vote after a reviewer leaves, but it no longer counts toward approval.</p>',
  );
}
function seat(i) {
  const e = here(),
    c = e.states[0],
    rank = i || c.rank,
    n = p.names[rank],
    waiting = !i && c.pending;
  show(
    "Civic Archive · Reviewer " + num(i + 1),
    label(
      i
        ? "Original reviewer"
        : waiting
          ? "Invited to replace Ari"
          : rank
            ? "Replacement reviewer"
            : "Original reviewer",
    ) +
      "<h2>" +
      n +
      "</h2>" +
      tag(
        voter(c, i)
          ? "Voted yes"
          : waiting
            ? "Waiting for a reply"
            : "Hasn’t voted",
        voter(c, i) ? "green" : "",
      ) +
      "<p>" +
      (waiting
        ? n +
          " can accept or decline the invitation before Stellar reaches ledger " +
          nk(c.deadline) +
          ". If another grant needs a reviewer first, NextSeat may change who it invites."
        : (i
            ? n + " stays on the review team for this grant. "
            : c.finalized
              ? n + " replaced Ari on this grant. The decision is final. "
              : rank
                ? n + " accepted the invitation to replace Ari. "
                : "Ari works for Civic Archive, the group asking for funding. That’s why Ari needs to step aside. ") +
          (voter(c, i)
            ? n + " voted yes. Two yes votes are needed."
            : n + " has not voted on Civic Archive.")) +
      "</p>" +
      addr("Reviewer’s Stellar test account", p.order[rank]) +
      openBtn(
        "See the decision history " + icon("right"),
        "grant-0",
        "outline",
      ),
  );
}
const reasons = {
  skip: "NextSeat invited Dee. Flo cannot accept an invitation addressed to Dee.",
  stale:
    "Ari tried to vote using the original reviewer list. The list had changed when Ari left, so that vote didn’t count.",
  "wrong-offer":
    "NextSeat first invited Dee to review Civic Archive. When two more grants needed reviewers, it invited Eli instead. Only Eli can accept this invitation.",
  "blocked-record":
    "Only Bea’s vote counts. Dee hasn’t agreed to take Ari’s place yet. NextSeat needs a replacement and a second yes vote to approve this grant.",
  "no-quorum":
    "Eli agreed to review the grant but hasn’t voted. Bea’s vote alone cannot approve it.",
  challenge:
    "Eli can still report a conflict and step aside. NextSeat waits for Stellar to publish six batches of transactions, called ledgers. Then it checks that both votes still count before recording the decision.",
  replay:
    "NextSeat had already recorded this grant. It blocked a second entry and kept the original decision.",
};
function inspect(e) {
  const txt = activityTitle(e),
    reject = !e.tx;
  const c = e.states?.[e.i],
    related = { "blocked-record": "skip", stale: "wrong-offer" }[e.id];
  show(
    reject ? "Blocked during a test" : "Recorded on Stellar Testnet",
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
          '</p><p class="hint">Stellar tested this action before anyone signed it. The test failed, so no transaction was sent. All three grants stayed unchanged.</p>'
        : "") +
      "<dl><dt>" +
      (reject ? "Tested at" : "Recorded at") +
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
          "</code></dd><dt>Reviewer list used</dt><dd>" +
          e.rev +
          "</dd><dt>Current list version</dt><dd>" +
          c.rev +
          "</dd><dt>Whose votes count</dt><dd>" +
          (names(c) || "None") +
          "</dd>" +
          (c.ready ? "<dt>Review ends</dt><dd>" + nk(c.ready) + "</dd>" : "")
        : "") +
      "</dl>" +
      (reject
        ? related
          ? openBtn(
              (related === "skip"
                ? "Why Flo couldn’t accept"
                : "Why Dee’s invitation changed") +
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
              : "Verify on Stellar") +
              " " +
              icon("right"),
            'data-verify="' + e.id + '"',
            "primary",
          ) +
          '<p id="verify-result" role="status">' +
          (checkedTx.has(e.tx)
            ? "The transaction matches Stellar’s public record."
            : "Check the transaction ID, result and ledger against Stellar’s test network.") +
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
    "How the demo works on Stellar",
    label("Stellar Testnet · protocol " + p.protocol) +
      "<h2>How does NextSeat check the vote?</h2><p>This demo runs on Stellar Testnet, a public network for testing with tokens that have no monetary value. Two programs, called smart contracts, check each decision.</p><p>The review panel contract tracks who can vote. The grant registry contract checks with that panel before it records a grant. It can record each grant only once.</p>" +
      ["panel", "registry"]
        .map(
          (k) =>
            addr(k === "panel" ? "Review panel" : "Award registry", p[k]) +
            explorer(p[k], "Inspect " + k, "contract"),
        )
        .join("") +
      "<h3>Where the demo came from</h3><p>" +
      (p === base ? "Recorded example" : "New local run") +
      " · ledgers " +
      nk(p.setup[0].ledger) +
      " – " +
      nk(p.steps.at(-1).ledger) +
      ". A ledger is a batch of transactions. The reviewers are fictional and use temporary accounts. Stellar can clear old test records.</p>" +
      link("Run a review " + icon("right"), "live", "primary") +
      link("Activity log " + icon("more"), "log", "outline") +
      (p !== base ? button("Restore the original demo", "data-restore") : ""),
  );
}
function openDetail(k) {
  if (k === "overview") return experience.explanation(true);
  if (k.startsWith("seat-")) return seat(+k.at(-1));
  if (k.startsWith("grant-")) return details(+k.at(-1), false);
  if (k === "network") return network();
  if (k === "run") return runView();
  if (k === "audit") return auditForm(0);
  if (k === "about")
    return show(
      "About NextSeat",
      "<h2>What if a reviewer works for the team asking for money?</h2>" +
        "<p>That reviewer has a conflict of interest. In this fictional example, Ari tells the panel that Civic Archive is Ari’s employer. NextSeat relies on reviewers to report conflicts themselves.</p>" +
        "<h3>Keep the other votes</h3><p>Ari steps aside. NextSeat removes Ari’s vote on Civic Archive. Bea’s vote still counts. Ari can still review other grants.</p>" +
        "<h3>Find a replacement</h3><p>NextSeat invites someone the panel has already cleared to review the grant. Accepting only means “I’ll review it.” The replacement still needs to vote.</p>" +
        "<h3>Check the decision on Stellar</h3><p>In our demo, two of three reviewers must vote yes. After a short wait for anyone to report a conflict, NextSeat records who approved the grant on Stellar Testnet. You’re replaying those steps. No money moves.</p>" +
        "<p>The Stellar Community Fund’s review panels inspired this example. The people, projects and voting rules are our own.</p>" +
        link("Choose replacements " + icon("right"), "matches", "outline") +
        openBtn("Why Stellar? " + icon("out"), "research"),
    );
  if (k === "research")
    return show(
      "Stellar and NextSeat",
      "<h2>Who can check the final vote?</h2><p>Anyone, including the team that applied. NextSeat uses two programs on Stellar. One keeps track of who can vote. The other checks the votes before it records a grant decision. It can only record that decision once.</p>" +
        "<h3>Why grant reviews?</h3><p>The Stellar Community Fund uses panels of experts to review projects. We built a fictional panel to test what happens when a reviewer steps aside after voting. The Fund has no role in this demo.</p>" +
        '<a class="outside" rel="noopener" target="_blank" href="https://communityfund.stellar.org/governance">How the Stellar Community Fund works ' +
        icon("out") +
        "</a><h3>How we tested replacements</h3><p>We tried all 512 ways to mark which of three people could review each of three grants. A separate program confirmed that NextSeat always covered as many grants as possible. Invitations can change until a reviewer accepts.</p><p>We ran these tests ourselves with fictional grants.</p>" +
        openBtn("View the two Stellar programs " + icon("out"), "network"),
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
  result.textContent = "Looking up this transaction on Stellar…";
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
        "The saved receipt differs from Stellar’s public record.";
      return;
    }
    checkedTx.add(e.tx);
    result.textContent =
      "Stellar confirmed this transaction in ledger " + nk(e.ledger) + ".";
  } catch (err) {
    result.textContent =
      "We couldn’t reach this record. Check your connection and try again. Older test records may have expired.";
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
  target.textContent = "Asking Stellar to check the replacement list…";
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
        ? "Stellar returned the same reviewers at ledger " +
          nk(data.result.latestLedger) +
          " · " +
          remote
            .map(
              (i, j) => p.grants[j] + " — " + (p.names[3 + i] || "No reviewer"),
            )
            .join(", ") +
          ". No invitations were sent."
        : "Stellar suggested different reviewers. Check your choices and try again.";
  } catch {
    if (version === matchId)
      target.textContent = matchMessage =
        "We couldn’t verify these names on Stellar. You can still try different combinations here. Check your connection and retry.";
  } finally {
    btn.disabled = false;
  }
}

// The local JSON file never leaves the browser. Only the selected round's
// prebuilt, unsigned award lookup and confirmed transaction hash go online.

function auditForm(i) {
  show(
    "Check a demo receipt",
    "<h2>Does this receipt match the vote?</h2><p>Select a receipt you downloaded from Grant decisions. The file stays on your device. NextSeat looks up the original decision on Stellar and compares the two.</p>" +
      '<label class="pick">Choose a receipt file (JSON)<input id="receipt-file" type="file" accept=".json,application/json"></label>' +
      '<p class="hint">Or compare two examples. Eli and Bea approved Civic Archive. The edited copy replaces Eli with Ari.</p>' +
      button("Original receipt", 'data-sample="' + i + '"', "outline") +
      button("Edited copy with Ari", 'data-edited="' + i + '"', "outline") +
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
      "This receipt is from a different review or is missing details. Choose a receipt from Grant decisions. To check a decision from your own review, open Check a grant.",
      "bad",
    );
    return;
  }
  const expected = receipt(i, proof),
    e = expected.record;
  const valid = same(object, expected);
  const mismatch = !same(object.award, expected.award)
    ? "recorded decision"
    : !same(object.record, e)
      ? "transaction details"
      : "reviewer list or file structure";
  result(
    valid
      ? "The receipt matches the saved example. Checking Stellar now…"
      : "The file differs from the example. Checking the original on Stellar…",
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
        "The decision on Stellar differs from the example. Do not rely on this receipt.",
        "bad",
      );
      return;
    }
    checkedTx.add(e.tx);
    const status = valid
      ? "This receipt matches the decision on Stellar’s test network."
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
        ". Decision recorded in ledger " +
        nk(e.ledger) +
        ". Checked at ledger " +
        nk(data.result.latestLedger) +
        ".",
      valid ? "ok" : "bad",
    );
  } catch {
    result(
      (valid
        ? "This receipt matches the saved example."
        : "Mismatch in " + mismatch + ".") +
        " We couldn’t check Stellar. Try again when connected. Older test records may have expired.",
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
    "Run with Python",
    "<h2>Repeat the recorded demo.</h2><p>The Python app on your computer creates temporary accounts and repeats this example on Stellar’s public test network. This takes a few minutes and uses free test tokens.</p>" +
      (!server.enabled
        ? "<h3>Enable local signing</h3><p>From the project folder, run these commands in a terminal. Open the local address printed by the server, then choose Activity log → Run with Python.</p><pre>python -m pip install -r stellar/requirements.txt\npython serve.py --enable-testnet</pre><p>You can also choose Run a review in the menu to start a review directly in your browser.</p>"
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
      toast("Review complete. Open it from the Activity log.");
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
  location.hash = "archive";
  route();
  toast(
    p === base
      ? "Original example restored"
      : "Your new Testnet round is loaded",
  );
}
function route() {
  const [, key] = location.hash.split("/");
  page = location.hash.slice(1).split("/")[0] || "room";
  if (
    ![
      "room",
      "archive",
      "proof",
      "verify",
      "compare",
      "delegate",
      "batch",
      "oldterms",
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
  $("#announce").textContent = "";
  document
    .querySelectorAll("nav a")
    .forEach((a) =>
      a.hash === "#" + (page === "local" || page === "reviewer" ? "live" : page)
        ? a.setAttribute("aria-current", "page")
        : a.removeAttribute("aria-current"),
    );
  ({
    room: experience.home,
    archive: room,
    live: committee.render,
    delegate: committee.render,
    batch: studio.launch,
    proof: experience.proof,
    verify: experience.verifier,
    compare: experience.compare,
    reviewer: studio.launch,
    local: liveRoom,
    matches,
    registry,
    log,
    terms: experience.terms,
    oldterms: documentsDesk.testing,
  })[page]();
  window.scrollTo(0, 0);
  if (page === "registry" && /^[012]$/.test(key)) details(+key, true);
}
function go(n) {
  if (n < 0 || n >= steps.length) return;
  chapter = n;
  room();
  if (main.getBoundingClientRect().top < 0)
    window.scrollTo({ top: 0, behavior: "instant" });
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
