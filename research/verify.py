"""Run the research checks without network access or external dependencies."""
import sys

sys.dont_write_bytecode = True

from benchmark import verify
from grants import verify_grants
from study import ROOT, grid, historical, load


def main():
    if not __debug__:
        raise SystemExit("Run Python without -O for full verification.")
    verify_grants()
    totals, rows = grid()
    archive = historical()
    assert {"archive": archive, "model": totals} == load("results.json")
    assert rows == load("cases.json")
    ranks = sum(x["published_count"] for x in archive.values())
    seats = sum(len(x["selected"]) for x in archive.values())
    print(f"IETF archive matched {ranks} current ranked positions and {seats} seats.")
    print(f"Checked {len(rows)} maps. {totals['complete']} allow full coverage.")
    fixture = ROOT.parent / "contracts" / "registry" / "tests" / "plans.bin"
    if fixture.exists():
        expected = bytes((a << 4) | (b << 2) | c for a, b, c in (r["plan"] for r in rows))
        assert fixture.read_bytes() == expected, "Soroban fixture differs from the study"
        print("All 512 contract fixture bytes match the computed plans.")
    verify(rows)
    print("Offline research checks passed.")


if __name__ == "__main__":
    main()
