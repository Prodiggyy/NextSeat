"""Single-run Stellar Testnet transport. No private keys are loaded or saved."""

import json
import threading
import time
from hashlib import sha256
from pathlib import Path

import requests
from stellar_sdk import Account, Keypair, Network, SorobanServer, TransactionBuilder
from stellar_sdk.soroban_rpc import SimulateTransactionResponse

RPC = "https://soroban-testnet.stellar.org"
FAUCET = "https://friendbot.stellar.org/"
PASSPHRASE = Network.TESTNET_NETWORK_PASSPHRASE
CLIENTS = threading.local()


def check(condition, message):
    if not condition:
        raise RuntimeError(message)


def write(path, payload):
    """Permit live readers without exposing a half-written response."""
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    temp.replace(path)


def rpc(method, **params):
    # Retry transport failures only. Retries of sendTransaction always use the
    # identical signed envelope, never a replacement or a different sequence.
    if not hasattr(CLIENTS, "client"):
        CLIENTS.client = requests.Session()
    for attempt in range(5):
        try:
            response = CLIENTS.client.post(
                RPC, timeout=30, allow_redirects=False,
                json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params},
            )
            response.raise_for_status()
            payload = response.json()
            check("result" in payload, f"{method}: {str(payload.get('error'))[:400]}")
            return payload["result"]
        except requests.RequestException:
            if attempt == 4:
                raise
            time.sleep(attempt + 1)


def simulate(tx):
    return rpc("simulateTransaction", transaction=tx.to_xdr())


def digest(data):
    return sha256(data).hexdigest()


def capture(tx, sim=None):
    return dict(requestXdr=tx.to_xdr(), simulation=sim, receipt=None, reads=[])


class Run:
    def __init__(self, directory: Path, window=120, delay=6, progress=None):
        self.directory = directory
        self.progress = progress
        directory.mkdir(parents=True, exist_ok=True)
        check(not any(directory.iterdir()), "Choose a fresh output directory.")
        self.evidence = directory / "evidence"
        self.evidence.mkdir()
        self.sdk = SorobanServer(RPC)
        network = rpc("getNetwork")
        check(network["passphrase"] == PASSPHRASE, "Unexpected network passphrase")
        self.admin = Keypair.random()
        self.seats = [Keypair.random() for _ in range(6)]
        self.sequences = {}
        grants = ["Civic Archive", "Signal Garden", "Open Atlas"]
        self.proof = dict(
            version=1, network="stellar:testnet", protocol=int(network["protocolVersion"]),
            panel=None, registry=None, wasm={}, admin=self.admin.public_key,
            order=[person.public_key for person in self.seats],
            names=["Ari", "Bea", "Cam", "Dee", "Eli", "Flo"], grants=grants,
            motions=[digest(s.encode("utf-8")) for s in grants],
            masks=[3, 5, 5], window=window, delay=delay,
            setup=[], steps=[], final=[], awards=[],
        )
        self.save()

    def save(self):
        write(self.directory / "proof.json", self.proof)

    def add(self, collection, details, evidence):
        receipt = evidence["receipt"]
        if receipt:
            details.update(tx=receipt["txHash"], status=receipt["status"],
                           ledger=int(receipt["ledger"]))
        else:
            details.update(tx=None, status="REJECTED",
                           ledger=int(evidence["simulation"]["latestLedger"]))
        write(self.evidence / (details["id"] + ".json"), evidence)
        self.proof[collection].append(details)
        self.save()
        update = {k: details[k] for k in ("id", "tx", "status", "ledger")}
        if self.progress:
            self.progress(update)
        else:
            print(json.dumps(update), flush=True)

    def builder(self, signer):
        addr = signer.public_key
        if addr not in self.sequences:
            for i in range(10):
                try:
                    self.sequences[addr] = self.sdk.load_account(addr).sequence
                    break
                except Exception:
                    if i == 9:
                        raise
                    time.sleep(1)
        return TransactionBuilder(Account(addr, self.sequences[addr]), PASSPHRASE,
                                  base_fee=1000).set_timeout(180)

    def send(self, tx, signer, evidence):
        sim = evidence["simulation"]
        if sim is not None:
            check(not sim.get("error"), str(sim.get("error"))[:500])
            tx = self.sdk.prepare_transaction(tx, SimulateTransactionResponse.model_validate(sim))
        check(0 < tx.transaction.fee < 100_000_000, "Unexpected Testnet transaction fee")
        tx.sign(signer)
        txid = tx.hash_hex()
        for _ in range(6):
            submission = rpc("sendTransaction", transaction=tx.to_xdr())
            check(submission["hash"] == txid, "Mismatched transaction hash")
            if submission["status"] in ("PENDING", "DUPLICATE"):
                break
            check(submission["status"] == "TRY_AGAIN_LATER", str(submission)[:300])
            time.sleep(2)
        for _ in range(90):
            receipt = rpc("getTransaction", hash=txid)
            if receipt["status"] != "NOT_FOUND":
                break
            time.sleep(1)
        check(receipt.get("status") == "SUCCESS" and receipt.get("txHash") == txid
              and receipt.get("ledger") and receipt.get("envelopeXdr") == tx.to_xdr(),
              f"Could not confirm signed transaction {txid}: {receipt.get('status')}")
        self.sequences[signer.public_key] = tx.transaction.sequence
        evidence["receipt"] = receipt

    def fund(self):
        response = requests.get(FAUCET, params={"addr": self.admin.public_key},
                                timeout=90, allow_redirects=False)
        response.raise_for_status()
        check(response.status_code == 200, "Testnet funding unavailable")
        tx = self.builder(self.admin)
        for addr in self.proof["order"]:
            tx.append_create_account_op(destination=addr, starting_balance="100")
        tx = tx.build()
        evidence = capture(tx)
        self.send(tx, self.admin, evidence)
        self.add("setup", {"id": "fund"}, evidence)
