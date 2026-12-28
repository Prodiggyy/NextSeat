"""Reproduce the browser's offline contract and v2 demo assets from the public source."""
import base64, hashlib, json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
data = root / "site" / "data"
wasm = {}
for role in ("panel", "registry"):
    b = (root / "artifacts" / ("nextseat_" + role + ".wasm")).read_bytes()
    assert hashlib.sha256(b).hexdigest() == json.loads((data/"proof.json").read_text())["wasm"][role]
    wasm[role] = base64.b64encode(b).decode("ascii")
(data / "wasm.js").write_text("window.NS_WASM="+json.dumps(wasm,sort_keys=True)+";\n",encoding="ascii")
path = root / "examples" / "packet" / "receipt.json"
if path.exists():
    packet = json.loads(path.read_text(encoding="utf-8"))
    (data/"award.js").write_text("window.NS_AWARD="+json.dumps(packet,sort_keys=True,separators=(",",":"))+";\n",encoding="ascii")
