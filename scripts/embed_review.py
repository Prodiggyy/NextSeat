"""Create the browser's pinned Testnet release from the built contracts."""
from pathlib import Path
import base64, hashlib, json
root=Path(__file__).resolve().parents[1]
files={name:(root/"artifacts"/f"nextseat_{name}.wasm").read_bytes() for name in ("review","sponsor")}
release={"hashes":{k:hashlib.sha256(v).hexdigest() for k,v in files.items()},
         "wasm":{k:base64.b64encode(v).decode("ascii") for k,v in files.items()}}
print(release["hashes"])
(root/"site/data/release.js").write_text('globalThis.NS_RELEASE='+json.dumps(release,separators=(",",":"))+';\n',encoding="utf8",newline="\n")
