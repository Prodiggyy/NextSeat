// Optional offline regression checks, no npm packages required.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { assignment, same, receipt } = require("../site/logic.js");
const proof = require("../site/data/proof.json");
const data = (p) => fs.readFileSync(path.resolve(__dirname, "..", p));
const payload = JSON.parse(
  data("site/data/record.js")
    .toString()
    .split("window.NS_PROOF=")[1]
    .trim()
    .replace(/;$/, ""),
);
const { preview, ...embedded } = payload;
assert.deepEqual(embedded, proof);
assert.equal(preview.awards.length, 3);
let greedy = 0,
  best = 0;
const fixture = data("contracts/registry/tests/plans.bin");
for (let a = 0; a < 8; a++)
  for (let b = 0; b < 8; b++)
    for (let c = 0; c < 8; c++) {
      const rows = [a, b, c],
        sol = assignment(rows, true);
      assert.equal(
        fixture[64 * a + 8 * b + c],
        (sol.best[0] << 4) + (sol.best[1] << 2) + sol.best[2],
        "Rust fixture " + rows,
      );
      if (sol.score === 3) best++;
      if (assignment(rows, false).score === 3) greedy++;
    }
assert.equal(best, 247);
assert.equal(greedy, 168);
for (let i = 0; i < 3; i++) {
  const original = receipt(i, proof);
  const candidate = JSON.parse(JSON.stringify(original));
  assert.ok(same(original, candidate));
  candidate.award.rank = 0;
  assert.ok(!same(original, candidate));
  assert.ok(!same(original, { ...original, extra: true }));
  assert.ok(
    !same(original, {
      ...original,
      record: { ...original.record, tx: "wrong" },
    }),
  );
}
console.log(
  "512 assignments agree with the Rust fixtures. Receipt comparisons and embedded proof passed.",
);
