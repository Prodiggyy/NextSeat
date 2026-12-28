"""Embed the unmodified public round for offline, file:// use."""
from pathlib import Path
import json
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "stellar"))
from preview import template

directory = ROOT / "site" / "data"
proof = json.loads((directory / "proof.json").read_text(encoding="utf-8"))
proof["preview"] = template(proof)
(directory / "record.js").write_text("window.NS_PROOF=" + json.dumps(proof, separators=(",", ":")) + ";\n", encoding="utf-8")
