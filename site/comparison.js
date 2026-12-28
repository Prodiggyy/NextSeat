window.NS_COMPARISON = {
  "version": 1,
  "grid": {
    "tested": 512,
    "feasible": 247,
    "first": 168,
    "scarce": 232,
    "nextseat": 247,
    "optimal": 247,
    "immediate": 168,
    "firstLocked": 196
  },
  "scenarios": [
    {
      "id": "two-reviewers",
      "title": "One reviewer steps aside",
      "change": "Two reviewers signed. One leaves before the community vote.",
      "grants": 1,
      "restart": 2,
      "scoped": 1,
      "nextseat": 1,
      "ready": 1,
      "note": "The other review still counts. The replacement must review the same proposal.",
      "ballot": true
    },
    {
      "id": "revision",
      "title": "The applicant revises the budget",
      "change": "Both reviewers signed version 1. The applicant adds $1 in version 2.",
      "grants": 1,
      "restart": 2,
      "scoped": 2,
      "nextseat": 2,
      "ready": 1,
      "note": "The earlier reviews cover the old amount. Both reviewers must sign again.",
      "ballot": true
    },
    {
      "id": "mixed",
      "title": "Three proposals before a vote",
      "change": "One reviewer leaves the first proposal. The second changes. The third stays as submitted.",
      "grants": 3,
      "restart": 4,
      "scoped": 3,
      "nextseat": 3,
      "ready": 3,
      "note": "One new review for the first, two for the second and none for the third.",
      "ballot": true
    },
    {
      "id": "five-person",
      "title": "Five reviewers, three approvals needed",
      "change": "Two proposals each lose one of their three approvals.",
      "grants": 2,
      "restart": 6,
      "scoped": 2,
      "nextseat": 2,
      "ready": 2,
      "note": "Each proposal keeps two approvals. The second proposal needs the only backup who can cover both.",
      "ballot": false
    },
    {
      "id": "early",
      "title": "A reviewer leaves early",
      "change": "Ari steps aside before anyone has voted.",
      "grants": 1,
      "restart": 2,
      "scoped": 2,
      "nextseat": 2,
      "ready": 1,
      "note": "There are no earlier approvals to keep.",
      "ballot": false
    },
    {
      "id": "shortage",
      "title": "One backup for two vacancies",
      "change": "Only Dee can cover either proposal. Each has lost one review.",
      "grants": 2,
      "restart": 2,
      "scoped": 1,
      "nextseat": 1,
      "ready": 1,
      "note": "Only one proposal can move on to a vote. These counts cover the one that can proceed.",
      "ballot": true
    }
  ],
  "observed": [
    {
      "version": 1,
      "grants": 3,
      "restart": 6,
      "kept": 1,
      "nextseat": 5,
      "transactions": [
        "9089abe2369e15ff90bfa7c8fb6a2ef40b1073f4b76bc8bcefc817507e9a193e",
        "e946c48ea38e579313f828866c9736be3bafa5a470ce3ee6c12856c75b81d9de",
        "beb3719d7f709f2d2f9c8b783aafa0521412ecaf705b70f51176d8a124f0fd8f",
        "5135326603fe62e1b51d672e45869ecda1149f59fbf7808e17a58c5acc16081f",
        "203dff5bc7b9e4e2a5464c39d7e20e3995c48dd40cb81a13a190282d31f3a34b"
      ]
    },
    {
      "version": 2,
      "grants": 1,
      "restart": 2,
      "kept": 1,
      "nextseat": 1,
      "transactions": [
        "0d3cfa469c03ebbe6f2054a79a1f3b58ea3e15237bc131bf7ad847835ff027e9"
      ]
    }
  ],
  "source": "https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/open-track"
};
