// Offline. Use the same matching function that powers Choose replacements.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { assignment } = require("../site/logic.js");
const cases = require("./committees.json");
const backups = ["Dee", "Eli", "Flo"];
const out = path.resolve(__dirname, "../site/comparison.js");
const read = file => JSON.parse(fs.readFileSync(file, "utf8"));
const source = "https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/open-track";

// An ordinary maximum bipartite matcher. It has no preference over tied plans.
function cardinality(rows) {
  const owners = new Map();
  function place(i, seen) {
    for (let b = 0; b < 3; b++) {
      if (!(rows[i] & (1 << b)) || seen.has(b)) continue;
      seen.add(b);
      if (!owners.has(b) || place(owners.get(b), seen)) {
        owners.set(b, i);
        return true;
      }
    }
    return false;
  }
  rows.forEach((_, i) => place(i, new Set()));
  return owners.size;
}

function plan(rows) {
  const { score, best } = assignment(rows, true);
  const taken = best.filter(b => b !== 3);
  assert.equal(taken.length, score);
  assert.equal(new Set(taken).size, score);
  best.forEach((b, i) => assert(b === 3 || (rows[i] & (1 << b))));
  assert.equal(score, cardinality(rows));
  return { score, best };
}

// Once an offer is accepted, the held seat and its backup leave the pool.
function committed(rows, batches) {
  let used = 0, start = 0, filled = 0;
  for (const end of batches) {
    const visible = rows.map((mask, i) => i >= start && i < end ? mask & ~used : 0);
    const { score, best } = plan(visible);
    filled += score;
    for (const b of best) if (b !== 3) used |= 1 << b;
    start = end;
  }
  return filled;
}

function grid() {
  const count = { tested: 0, feasible: 0, first: 0, scarce: 0, nextseat: 0,
    optimal: 0, immediate: 0, firstLocked: 0 };
  for (let code = 0; code < 512; code++) {
    const rows = [code >> 6, (code >> 3) & 7, code & 7];
    // Six permutations of distinct backups give an independent feasibility test.
    const feasible = [0, 1, 2].some(a => [0, 1, 2].some(b =>
      a !== b && (rows[0] & (1 << a)) && (rows[1] & (1 << b)) &&
      (rows[2] & (1 << (3 - a - b)))));
    const size = mask => backups.filter((_, b) => mask & (1 << b)).length;
    const scarce = [...rows].sort((x, y) => size(x) - size(y));
    const complete = {
      first: assignment(rows, false).score === 3,
      scarce: assignment(scarce, false).score === 3,
      nextseat: plan(rows).score === 3,
      optimal: cardinality(rows) === 3,
      immediate: committed(rows, [1, 2, 3]) === 3,
      firstLocked: committed(rows, [1, 3]) === 3,
    };
    assert.equal(complete.nextseat, feasible);
    assert.equal(complete.immediate, complete.first);
    count.tested++;
    if (feasible) count.feasible++;
    for (const [k, v] of Object.entries(complete)) if (v) count[k]++;
  }
  return count;
}

// A proposal can move to the simulated ballot only with enough distinct
// current reviewers on the current version, a full panel and a matching handoff.
function eligible(seats, approvals, threshold, version, submitted) {
  const current = new Set(approvals.filter(a => a.version === version &&
    seats.includes(a.name)).map(a => a.name));
  return submitted === version && !seats.includes(null) && current.size >= threshold;
}

function scenario({ id, title, change, note, committee, threshold, ballot, proposals }) {
  assert(Array.isArray(committee) && new Set(committee).size === committee.length);
  assert(committee.every(name => typeof name === "string" && name && !backups.includes(name)));
  assert(Number.isInteger(threshold) && threshold >= 1 && threshold <= committee.length);
  assert(typeof ballot === "boolean" && proposals.length >= 1 && proposals.length <= 3);
  assert.equal(new Set(proposals.map(p => p.id)).size, proposals.length);
  const masks = [0, 0, 0];
  proposals.forEach((p, i) => {
    assert(typeof p.id === "string" && p.id.length);
    assert(p.revise === undefined || typeof p.revise === "boolean");
    assert.equal(new Set(p.signed).size, p.signed.length);
    assert(p.signed.every(name => committee.includes(name)));
    if (p.leave === undefined) return;
    assert(committee.includes(p.leave));
    for (const name of p.eligible) {
      assert(backups.includes(name));
      masks[i] |= 1 << backups.indexOf(name);
    }
  });
  const { best } = plan(masks);
  const totals = { id, title, change, grants: proposals.length, restart: 0,
    scoped: 0, nextseat: 0, ready: 0, note, ballot };
  const detail = proposals.map((p, i) => {
    const version = p.revise ? 2 : 1;
    const replacement = backups[best[i]] ?? null;
    const seats = committee.map(name => name === p.leave ? replacement : name);
    // Equal assignment and threshold for all three policies. Skip blocked cases
    // for everyone so a shortage cannot be counted as work saved.
    if (seats.includes(null)) return { id: p.id, stage: "vacancy" };
    const votes = p.signed.map(name => ({ name, version: 1 }));
    const restart = p.leave || p.revise ? [] : votes;
    const scoped = votes.filter(a => seats.includes(a.name) && a.version === version);
    // NextSeat model. Clear the departing seat's bit. A new proposal version
    // would require a new review in current deployments, never a vote transfer.
    const flags = committee.map(name => !p.revise && name !== p.leave && p.signed.includes(name));
    const nextseat = seats.flatMap((name, j) => flags[j] ? [{ name, version }] : []);
    assert.deepEqual(nextseat.map(a => a.name).sort(), scoped.map(a => a.name).sort());
    const fresh = {};
    for (const [policy, existing] of Object.entries({ restart, scoped, nextseat })) {
      const approvals = [...existing];
      for (const name of seats) {
        if (approvals.length >= threshold) break;
        if (!approvals.some(a => a.name === name)) approvals.push({ name, version });
      }
      assert(eligible(seats, approvals, threshold, version, version));
      fresh[policy] = approvals.length - existing.length;
      totals[policy] += fresh[policy];
    }
    totals.ready++;
    return { id: p.id, version, replacement, kept: nextseat.map(a => a.name), fresh,
      stage: ballot ? "community vote" : "panel complete" };
  });
  return { totals, detail };
}

// Count real signed approval calls after the first departure, including the
// non-departing votes still visible after every departure. Never count preflights.
function recorded(proof) {
  const steps = proof.steps.filter(s => s.tx && s.status === "SUCCESS");
  const leaving = steps.filter(s => s.fn === "leave");
  const earliest = steps.indexOf(leaving[0]);
  assert(earliest >= 0);
  const touched = leaving.map(s => s.i);
  const last = steps.indexOf(leaving.at(-1));
  assert.equal(new Set(touched).size, touched.length);
  assert(steps.slice(earliest, last + 1).every(s => s.fn === "leave"));
  assert(touched.every(i => proof.awards[i]?.finalized));
  const pop = n => [1, 2, 4].filter(b => n & b).length;
  const kept = touched.reduce((n, i) => n + pop(steps[last].states[i].votes), 0);
  const fresh = steps.slice(last + 1).filter(s => s.fn === "approve" && touched.includes(s.i));
  const restart = touched.length * 2; // counterfactual, not a submitted transaction
  assert.equal(fresh.length + kept, restart);
  return { version: proof.version, grants: touched.length, restart, kept,
    nextseat: fresh.length, transactions: fresh.map(s => s.tx) };
}

function report() {
  const v1 = read(path.resolve(__dirname, "../site/data/proof.json"));
  const v2 = read(path.resolve(__dirname, "../examples/packet/receipt.json")).proof;
  return { version: 1, grid: grid(), scenarios: cases.map(c => scenario(c).totals),
    observed: [recorded(v1), recorded(v2)], source };
}

function script() {
  return "window.NS_COMPARISON = " + JSON.stringify(report(), null, 2) + ";\n";
}

if (require.main === module) {
  const [arg, file] = process.argv.slice(2);
  if (arg === "--write") fs.writeFileSync(out, script(), "utf8");
  else if (arg === "--check") {
    assert.equal(fs.readFileSync(out, "utf8").replaceAll("\r\n", "\n"), script());
    console.log("Published comparison matches the local benchmark.");
  } else if (arg === "--custom" && file) console.log(JSON.stringify(read(file).map(scenario), null, 2));
  else if (!arg) console.log(JSON.stringify(report(), null, 2));
  else throw new Error("Use --check, --write, --custom FILE or no arguments.");
}

module.exports = { scenario, grid, eligible, committed, report, script };
