"""Read Stellar Testnet XDR and query only public, read-only ledger endpoints."""
from hashlib import sha256
import time

import requests
from stellar_sdk import Address, Keypair, Network, StrKey, TransactionEnvelope, scval, xdr

NETWORK = Network.TESTNET_NETWORK_PASSPHRASE
RPC = "https://soroban-testnet.stellar.org"
HORIZON = "https://horizon-testnet.stellar.org"


def require(ok, reason):
    # Keep every check enabled under python -O.
    if not ok:
        raise ValueError(reason)


def plain(value):
    if isinstance(value, Address):
        return value.address
    if isinstance(value, bytes):
        return value.hex()
    if isinstance(value, dict):
        return {plain(k): plain(v) for k, v in value.items()}
    if isinstance(value, list):
        return [plain(v) for v in value]
    return value


def native(sc):
    return plain(scval.to_native(sc))


def address(sc_address):
    return Address.from_xdr_sc_address(sc_address).address


def envelope(encoded, source, tx=None):
    env = TransactionEnvelope.from_xdr(encoded, NETWORK)
    require(env.transaction.source.account_id == source, "wrong transaction source")
    require(all(op.source is None for op in env.transaction.operations), "unexpected operation source")
    if tx is None:
        require(not env.signatures, "simulation request should be unsigned")
    else:
        require(env.hash_hex() == tx, "Testnet transaction hash mismatch")
        require(len(env.signatures) == 1, "expected one source signature")
        try:
            Keypair.from_public_key(source).verify(env.hash(), env.signatures[0].signature)
        except Exception as exc:
            raise ValueError("invalid source signature") from exc
    return env.transaction.operations


def parse_receipt(entry, receipt, source):
    require(receipt["status"] == entry["status"] == "SUCCESS", "not a successful receipt")
    require(receipt["ledger"] == entry["ledger"], "receipt ledger differs")
    if "txHash" in receipt:
        require(receipt["txHash"] == entry["tx"], "wrong receipt hash")
    ops = envelope(receipt["envelopeXdr"], source, entry["tx"])
    result = xdr.TransactionResult.from_xdr(receipt["resultXdr"])
    require(result.result.code == xdr.TransactionResultCode.txSUCCESS, "transaction result failed")
    require(len(result.result.results) == len(ops), "operation count differs")
    meta = xdr.TransactionMeta.from_xdr(receipt["resultMetaXdr"])
    require(meta.v == 4 and len(meta.v4.operations) == len(ops), "missing operation metadata")
    return ops, meta.v4


def deploy_id(created, admin):
    preimage = created.contract_id_preimage
    require(address(preimage.from_address.address) == admin, "unexpected deployer")
    # Same preimage as Stellar Core: Testnet network ID, creator address and salt.
    ident = xdr.HashIDPreimageContractID(xdr.Hash(sha256(NETWORK.encode()).digest()), preimage)
    data = xdr.HashIDPreimage(xdr.EnvelopeType.ENVELOPE_TYPE_CONTRACT_ID, contract_id=ident)
    return StrKey.encode_contract(sha256(data.to_xdr_bytes()).digest())


def instance(data, contract, digest):
    item = data.contract_data
    require(address(item.contract) == contract, "wrong instance address")
    require(item.key.type == xdr.SCValType.SCV_LEDGER_KEY_CONTRACT_INSTANCE, "wrong storage key")
    require(item.durability == xdr.ContractDataDurability.PERSISTENT, "wrong durability")
    inst = item.val.instance
    require(inst.executable.wasm_hash.hash.hex() == digest, "instance points at wrong WASM")
    entries = inst.storage.sc_map
    state = {native(pair.key): native(pair.val) for pair in entries}
    require(len(entries) == len(state), "duplicate instance key")
    return state


def transitions(meta, proof, ledger):
    """Extract before/after instance snapshots from actual operation metadata."""
    ids = {proof[role]: role for role in ("panel", "registry")}
    before, after = {}, {}
    for op in meta.operations:
        for delta in op.changes.ledger_entry_changes:
            item = delta.created or delta.updated or delta.state
            if not item or not item.data.contract_data:
                continue
            contract = address(item.data.contract_data.contract)
            require(contract in ids, "unexpected contract write")
            role = ids[contract]
            values = before if delta.state else after
            require(role not in values, "repeated instance in metadata")
            if not delta.state:
                require(item.last_modified_ledger_seq.uint32 == ledger, "write in wrong ledger")
            values[role] = instance(item.data, contract, proof["wasm"][role])
    return before, after


def ledger_keys(proof):
    for role in ("panel", "registry"):
        data = xdr.LedgerKeyContractData(
            Address(proof[role]).to_xdr_sc_address(),
            xdr.SCVal(xdr.SCValType.SCV_LEDGER_KEY_CONTRACT_INSTANCE),
            xdr.ContractDataDurability.PERSISTENT,
        )
        yield role, xdr.LedgerKey(xdr.LedgerEntryType.CONTRACT_DATA, contract_data=data).to_xdr()
        code = xdr.LedgerKeyContractCode(xdr.Hash(bytes.fromhex(proof["wasm"][role])))
        yield role + "-code", xdr.LedgerKey(xdr.LedgerEntryType.CONTRACT_CODE, contract_code=code).to_xdr()


def comparable_meta(encoded):
    """Different RPC nodes time the same invocation differently.

    Normalize just the Core wall-clock nanosecond count, keeping contract
    events, ledger entries, return values and all other XDR fields intact.
    """
    meta = xdr.TransactionMeta.from_xdr(encoded)
    clock = [scval.to_symbol("core_metrics"), scval.to_symbol("invoke_time_nsecs")]
    for diag in meta.v4.diagnostic_events:
        event = diag.event
        if (event.contract_id is None and event.type == xdr.ContractEventType.DIAGNOSTIC
                and event.body.v0.topics == clock and event.body.v0.data.u64 is not None):
            event.body.v0.data = scval.to_uint64(0)
    return meta.to_xdr_bytes()


class PublicTestnet:
    def __init__(self):
        self.client = requests.Session()

    def rpc(self, method, params):
        require(method in ("getNetwork", "getLedgerEntries", "getTransaction"), "read-only methods only")
        body = {"id": 1, "jsonrpc": "2.0", "method": method, "params": params}
        for delay in (1, 2, 4):
            response = self.client.post(RPC, json=body, timeout=25)
            if response.status_code not in (429, 502, 503, 504):
                break
            time.sleep(delay)
        response.raise_for_status()
        doc = response.json()
        require("result" in doc, f"RPC {method} failed: {doc.get('error')}")
        return doc["result"]

    def check_current(self, proof, expected, last_writes):
        network = self.rpc("getNetwork", {})
        require(network["passphrase"] == NETWORK, "not Testnet")
        require(int(network["protocolVersion"]) >= proof["protocol"], "older protocol than proof")
        keys = dict(ledger_keys(proof))
        snap = self.rpc("getLedgerEntries", {"keys": list(keys.values())})
        items = {row["key"]: row for row in snap["entries"]}
        require(set(items) == set(keys.values()), "missing live contract or code (expired or Testnet reset?)")
        for role, key in keys.items():
            row = items[key]
            data = xdr.LedgerEntryData.from_xdr(row["xdr"])
            if role.endswith("-code"):
                digest = sha256(data.contract_code.code).hexdigest()
                require(digest == proof["wasm"][role[:-5]], f"wrong live {role} hash")
            else:
                require(instance(data, proof[role], proof["wasm"][role]) == expected[role],
                        f"live {role} differs from the recorded end state")
                require(int(row["lastModifiedLedgerSeq"]) == last_writes[role], f"unexpected later {role} write")
        print(f"Live Testnet ledger {snap['latestLedger']}: both instances and both WASM hashes match.")

    def check_transaction(self, entry, saved):
        tx = entry["tx"]
        now = self.rpc("getTransaction", {"hash": tx})
        if now["status"] == "NOT_FOUND":
            # Horizon may retain older receipts after the RPC retention window.
            response = self.client.get(f"{HORIZON}/transactions/{tx}", timeout=25)
            require(response.status_code != 404, f"{tx} unavailable on RPC and Horizon")
            response.raise_for_status()
            row = response.json()
            require(row["hash"] == tx and row["successful"] is True, "Horizon hash or status mismatch")
            now = dict(status="SUCCESS", ledger=row["ledger"], envelopeXdr=row["envelope_xdr"],
                       resultXdr=row["result_xdr"], resultMetaXdr=row.get("result_meta_xdr"))
            require(now["resultMetaXdr"], "Horizon lacks metadata, cannot fully confirm this receipt")
            provider = "Horizon"
        else:
            provider = "RPC"
        for key in ("ledger", "status", "envelopeXdr", "resultXdr"):
            require(now[key] == saved[key], f"{entry['id']}: {provider} {key} differs")
        require(comparable_meta(now["resultMetaXdr"]) == comparable_meta(saved["resultMetaXdr"]),
                f"{entry['id']}: {provider} resultMetaXdr differs")
        print(f"  {provider:7} {entry['ledger']}  {entry['id']}  {tx}")
