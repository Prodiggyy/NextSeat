"""Verify every frozen plan by extending partial assignments one row at a time."""
from itertools import product
from pathlib import Path


def expected(rows):
    candidates = [()]
    for mask in rows:
        candidates = [
            prefix + (choice,)
            for prefix in candidates
            for choice in range(4)
            if choice == 3 or (mask & (1 << choice) and choice not in prefix)
        ]
    return min(candidates, key=lambda plan: (plan.count(3), plan))


if __name__ == "__main__":
    fixture = Path(__file__).with_name("plans.bin").read_bytes()
    if len(fixture) != 512:
        raise SystemExit("Expected one assignment per matrix")
    for code, masks in zip(fixture, product(range(8), repeat=3), strict=True):
        assignment = (code >> 4, (code >> 2) & 3, code & 3)
        if assignment != expected(masks):
            raise SystemExit(f"Wrong assignment for {masks}: {assignment}")
    print("All 512 plans maximize coverage and satisfy priority order.")
