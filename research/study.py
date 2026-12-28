"""Reproduce archived numeric selections and the bounded assignment experiment."""
import hashlib
import json
from collections import Counter
from itertools import combinations, product
from pathlib import Path

ROOT = Path(__file__).resolve().parent
VACANT = 3


def load(name):
    return json.loads((ROOT / name).read_text(encoding="utf-8"))


def historical_rank(pool, inputs, count, prefix=b""):
    """Interoperate with archived RFC 3797 results only. No new draws."""
    seed = prefix + "".join(
        "".join(f"{n}." for n in sorted(source)) + "/" for source in inputs
    ).encode("ascii")
    people = list(range(1, pool + 1))
    order = []
    for index in range(count):
        counter = index.to_bytes(2, "big")
        digest = hashlib.md5(counter + seed + counter, usedforsecurity=False).digest()
        order.append(people.pop(int.from_bytes(digest, "big") % len(people)))
    return order


def historical():
    results = {}
    for year, data in load("archive.json").items():
        ranks = historical_rank(data["pool"], data["inputs"], len(data["expected"]))
        assert ranks == data["expected"], year
        result = {"raw_order": ranks, "published_count": len(ranks)}
        if year == "2024":
            # Recreate the superseded input separately from the corrected list.
            original = historical_rank(162, data["inputs"], 10, prefix=b"./")
            assert original == data["withdrawn_order"]
            result["superseded_order"] = original

        chosen, skipped, affiliations = [], [], Counter()
        for rank, person in enumerate(ranks, start=1):
            if person in data.get("declined", []):
                skipped.append([rank, "declined"])
                continue
            # Only the published grouping relevant to the cap was transcribed.
            group = "group_A" if person in data.get("grouped", []) else person
            if affiliations[group] >= 2:
                skipped.append([rank, "group at cap"])
                continue
            affiliations[group] += 1
            chosen.append(person)
            if len(chosen) == 10:
                break
        assert sorted(chosen) == sorted(data["announced"]), year
        result.update(selected=chosen, skipped=skipped, confirmed_later=data.get("pending", []))
        results[year] = result
    return results


def choices(mask):
    return [person for person in range(3) if mask & (1 << person)]


def greedy(rows, scarce_first=False):
    available = 7
    plan = [VACANT] * 3
    order = list(range(3))
    if scarce_first:
        order.sort(key=lambda i: rows[i].bit_count())
    for i in order:
        eligible = choices(available & rows[i])
        if eligible:
            plan[i] = eligible[0]
            available &= ~(1 << plan[i])
    return plan


def shortage(rows):
    """Return a smallest subset with fewer eligible people than open seats."""
    for size in range(1, 4):
        for group in combinations(range(3), size):
            union = 0
            for i in group:
                union |= rows[i]
            if union.bit_count() < size:
                return {"proposals": list(group), "eligible": choices(union)}
    return None


def best(rows, i=0, available=7):
    if i == 3:
        return []
    options = [
        [person] + best(rows, i + 1, available & ~(1 << person))
        for person in choices(rows[i] & available)
    ]
    options.append([VACANT] + best(rows, i + 1, available))
    return min(options, key=lambda plan: (plan.count(VACANT), plan))


def independent_max(rows):
    """An augmenting-path matcher cross-checks coverage independently of priority."""
    owners = {}

    def place(row, seen):
        for col in choices(rows[row]):
            if col in seen:
                continue
            seen.add(col)
            if col not in owners or place(owners[col], seen):
                owners[col] = row
                return True
        return False

    return sum(place(row, set()) for row in range(3))


def grid():
    counts, examples = Counter(), []
    for masks in product(range(8), repeat=3):
        ranked = greedy(masks)
        scarce = greedy(masks, scarce_first=True)
        plan = best(masks)
        proof = shortage(masks)
        size = 3 - plan.count(VACANT)
        assert size == independent_max(masks)
        assert (size == 3) == (proof is None)
        assert len(set(plan) - {VACANT}) == size
        assert all(j == VACANT or masks[i] & (1 << j) for i, j in enumerate(plan))
        counts.update({
            "graphs": 1,
            "graphs_with_each_row_nonempty": int(all(masks)),
            "max_slots": size,
            "greedy_slots": 3 - ranked.count(VACANT),
            "scarce_first_slots": 3 - scarce.count(VACANT),
            "complete": int(size == 3),
            "complete_greedy": int(VACANT not in ranked),
            "complete_scarce_first": int(VACANT not in scarce),
            "infeasible": int(proof is not None),
            "nontrivial_infeasible": int(proof is not None and all(masks)),
        })
        examples.append(dict(masks=list(masks), ranked=ranked, scarce_first=scarce,
                             plan=plan, shortage=proof))
    return dict(counts), examples


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run Python without -O for full verification.")
    print(json.dumps({"archive": historical(), "model": grid()[0]}, indent=2))
