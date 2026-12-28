"use strict";
// Network reads only. Always supply an independently sourced sponsor contract ID.
const fs = require("node:fs");
const { api } = require("./review-cli.cjs");
const [, , file, flag, pin] = process.argv;
if (flag !== "--sponsor" || !pin || !file)
  throw Error("node scripts/verify-decision.cjs FILE --sponsor C…");
const doc = JSON.parse(fs.readFileSync(file, "utf8"));
api
  .verify(doc, pin)
  .then((state) => {
    console.log(
      JSON.stringify(
        {
          verified: true,
          ledger: state.ledger,
          terms: doc.bundle.packet.form,
          decision: state.result === 1 ? "approved" : "rejected",
          yes: api.names.filter((_, i) => state.votes & (1 << i)),
          no: api.names.filter((_, i) => state.no & (1 << i)),
          paidTestXLM: state.paid ? 1 : 0,
          recipient: doc.bundle.packet.recipient,
        },
        null,
        2,
      ),
    );
  })
  .catch((err) => {
    console.error("Not verified.", err.message);
    process.exitCode = 1;
  });
