"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const { scenario, grid, eligible, committed, report, script } = require("./compare.cjs");
const cases = require("./committees.json");

test("every feasible eligibility table, conventional alternatives and timing", () => {
  assert.deepEqual(grid(), { tested: 512, feasible: 247, first: 168, scarce: 232,
    nextseat: 247, optimal: 247, immediate: 168, firstLocked: 196 });
});

test("the real three-grant example needs all departures before Dee accepts", () => {
  assert.equal(committed([3, 5, 5], [3]), 3);
  assert.equal(committed([3, 5, 5], [1, 3]), 2);
});

test("the simulated vote handoff rejects stale, departed, duplicate and unfilled reviews", () => {
  const seats = ["Dee", "Bea"];
  const a = { name: "Dee", version: 2 }, b = { name: "Bea", version: 2 };
  assert(eligible(seats, [a, b], 2, 2, 2));
  assert(!eligible(seats, [a, b], 2, 2, 1));
  assert(!eligible(seats, [a, { ...b, version: 1 }], 2, 2, 2));
  assert(!eligible(seats, [{ ...a, name: "Ari" }, b], 2, 2, 2));
  assert(!eligible(seats, [b, b], 2, 2, 2));
  assert(!eligible([null, "Bea"], [b], 1, 2, 2));
});

test("a fresh decision on a revised proposal discards all old votes", () => {
  const { totals, detail } = scenario(cases.find(c => c.id === "mixed"));
  assert.deepEqual([totals.restart, totals.scoped, totals.nextseat], [4, 3, 3]);
  assert.deepEqual(detail.map(d => d.kept), [["Bea"], [], ["Ari", "Bea"]]);
  assert.deepEqual(detail.map(d => d.version), [1, 2, 1]);
  assert(detail.every(d => d.stage === "community vote"));
});

test("custom committee and per-proposal records retain the same valid approvals", () => {
  const { totals, detail } = scenario(cases.find(c => c.id === "five-person"));
  assert.deepEqual(detail.map(d => d.replacement), ["Eli", "Dee"]);
  assert.deepEqual([totals.restart, totals.scoped, totals.nextseat], [6, 2, 2]);
  assert(detail.every(d => d.stage === "panel complete"));
});

test("blocked proposals never count as completed or saved work", () => {
  const { totals, detail } = scenario(cases.find(c => c.id === "shortage"));
  assert.deepEqual(detail.map(d => d.stage), ["community vote", "vacancy"]);
  assert.deepEqual([totals.ready, totals.grants, totals.restart, totals.nextseat], [1, 2, 2, 1]);
});

test("reject an invalid roster, impossible quorum, duplicate vote or unknown backup", () => {
  const c = cases[0], p = c.proposals[0];
  assert.throws(() => scenario({ ...c, committee: ["Ari", "Ari"] }));
  assert.throws(() => scenario({ ...c, threshold: 3 }));
  assert.throws(() => scenario({ ...c, proposals: [{ ...p, signed: ["Ari", "Ari"] }] }));
  assert.throws(() => scenario({ ...c, proposals: [{ ...p, eligible: ["Jan"] }] }));
});

test("count only successful post-departure approval calls in both saved Testnet runs", () => {
  const runs = report().observed;
  assert.deepEqual(runs.map(r => [r.version, r.grants, r.nextseat, r.kept]),
    [[1, 3, 5, 1], [2, 1, 1, 1]]);
  assert.equal(runs[1].transactions[0],
    "0d3cfa469c03ebbe6f2054a79a1f3b58ea3e15237bc131bf7ad847835ff027e9");
});

test("browser data is a reproducible standalone assignment", () => {
  const saved = fs.readFileSync(path.resolve(__dirname, "../site/comparison.js"), "utf8");
  assert.equal(saved.replaceAll("\r\n", "\n"), script());
  assert.deepEqual(JSON.parse(saved.trim().slice("window.NS_COMPARISON = ".length, -1)), report());
});
