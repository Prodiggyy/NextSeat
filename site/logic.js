"use strict";
// Shared, side-effect-free rules for the preview and applicant exports.
function assignment(rows, optimal) {
  let best = [3, 3, 3],
    score = -1;
  function visit(i, used, path, n) {
    if (i === 3) {
      if (n > score) {
        score = n;
        best = path;
      }
      return;
    }
    for (let j = 0; j < 4; j++) {
      if (j !== 3 && (!(rows[i] & (1 << j)) || used & (1 << j))) continue;
      visit(i + 1, used | (1 << j), [...path, j], n + (j !== 3));
      if (!optimal) break;
    }
  }
  visit(0, 0, [], 0);
  return { best, score };
}
function same(a, b) {
  if (a === b) return true;
  if (
    !a ||
    !b ||
    typeof a !== "object" ||
    typeof b !== "object" ||
    Array.isArray(a) !== Array.isArray(b)
  )
    return false;
  const keys = Object.keys(b);
  return (
    keys.length === Object.keys(a).length &&
    keys.every((k) => Object.hasOwn(a, k) && same(a[k], b[k]))
  );
}
function receipt(i, proof) {
  const row = proof.steps.find((e) => e.fn === "record" && e.tx && e.i === i),
    c = proof.awards[i];
  return {
    network: proof.network,
    grant: proof.grants[i],
    registry: proof.registry,
    panel: proof.panel,
    order: proof.order,
    names: proof.names,
    award: c,
    record: {
      tx: row.tx,
      ledger: row.ledger,
      i,
      rev: row.rev,
      motion: row.motion,
    },
  };
}
if (typeof module !== "undefined")
  module.exports = { assignment, same, receipt };
