"""Verify stored PrefLib histograms, optionally rebuilding them from local files."""
import argparse
import hashlib
import random
import re
from collections import Counter
from pathlib import Path

from study import VACANT, grid, load

SAMPLES = 50_000
SETTINGS = ("yes", "yes_or_maybe", "all_nonconflicted")
METHODS = ("ranked", "scarce_first", "plan")


def parse(raw):
    text = raw.decode("utf-8")
    papers = int(re.search(r"NUMBER ALTERNATIVES: (\d+)", text).group(1))
    reviewers = int(re.search(r"NUMBER VOTERS: (\d+)", text).group(1))
    assert "CATEGORY NAME 1: Yes" in text and "CATEGORY NAME 2: Maybe" in text
    profiles = []
    for line in text.splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        count, groups = line.split(":", 1)
        groups = re.findall(r"\{[^}]*\}|\d+", groups)
        assert len(groups) == 3
        row = [0] * (papers + 1)
        for category, group in enumerate(groups, 1):
            for paper in map(int, re.findall(r"\d+", group)):
                assert 1 <= paper <= papers and row[paper] == 0
                row[paper] = category
        profiles.extend([row] * int(count))
    assert len(profiles) == reviewers
    return papers, profiles


def rebuild(index, source, directory):
    """Read a local copy and require the exact input digest before sampling."""
    path = directory / source["file"].rsplit("/", 1)[1]
    raw = path.read_bytes()
    assert hashlib.sha256(raw).hexdigest() == source["sha256"], path
    count, profiles = parse(raw)
    assert (count, len(profiles)) == (source["papers"], source["reviewers"])
    rng = random.Random(20261227 + index)
    bins = {setting: Counter() for setting in SETTINGS}
    example = None
    for _ in range(SAMPLES):
        people = rng.sample(range(len(profiles)), 3)
        papers = rng.sample(range(1, count + 1), 3)
        yes, maybe, broad = 0, 0, 0
        for paper in papers:
            for person in reversed(people):
                value = profiles[person][paper]
                yes = 2 * yes + (value == 1)
                maybe = 2 * maybe + (value in (1, 2))
                broad = 2 * broad + (value != 0)
        for setting, code in zip(SETTINGS, (yes, maybe, broad), strict=True):
            bins[setting][code] += 1
        if example is None and maybe == 3 * 64 + 5 * 8 + 5:
            example = dict(people_file_rows=[p + 1 for p in people],
                           paper_ids=papers, masks=[3, 5, 5])
    assert example == source["example"], path
    for setting in SETTINGS:
        assert [bins[setting][i] for i in range(512)] == source[setting]["histogram"], path
    print(f"Rebuilt and matched {path.name}")


def verify(rows, raw_dir=None):
    sources = load("benchmark.json")
    assert len(sources) == 3 and len(rows) == 512
    totals = {setting: Counter() for setting in SETTINGS}
    for index, source in enumerate(sources, 1):
        if raw_dir:
            rebuild(index, source, raw_dir)
        for setting in SETTINGS:
            hist = source[setting]["histogram"]
            assert len(hist) == 512 and sum(hist) == SAMPLES
            assert all(type(n) is int and n >= 0 for n in hist)
            counts = {
                method: sum(n for code, n in enumerate(hist) if VACANT not in rows[code][method])
                for method in METHODS
            }
            assert counts == source[setting]["counts"]
            totals[setting].update(counts)
    print(f"Fully staffed samples per assumption, out of {SAMPLES * len(sources):,}")
    for setting, totals_for_setting in totals.items():
        print(setting, dict(totals_for_setting))
    if raw_dir is None:
        print("Reweighted archived histograms. Raw source files were not loaded.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run Python without -O for full verification.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw-dir", type=Path, help="Folder containing the three .cat files")
    verify(grid()[1], parser.parse_args().raw_dir)
