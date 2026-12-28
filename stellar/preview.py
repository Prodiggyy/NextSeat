"""Build an unsigned plan preview for simulateTransaction. No signing API."""

from base64 import b64decode, b64encode
from struct import pack

from stellar_sdk import Account, Network, TransactionBuilder, scval


def _tx(proof, masks):
    unsigned = (
        TransactionBuilder(Account(proof["admin"], 0), Network.TESTNET_NETWORK_PASSPHRASE,
                           base_fee=1000)
        .add_time_bounds(0, 0)
        .append_invoke_contract_function_op(
            proof["panel"], "plan", [scval.to_vec([scval.to_uint32(m) for m in masks])]
        )
        .build()
    )
    return b64decode(unsigned.to_xdr())


def template(proof):
    """Return base64 envelope and three big-endian u32 mask offsets in bytes.

    Compare two SDK-built envelopes to locate the masks without depending on
    fixed transaction header offsets. The caller may insert only values 0..7.
    """
    if proof.get("network") != "stellar:testnet":
        raise ValueError("Expected a Stellar Testnet proof")
    masks = proof["masks"]
    if len(masks) != 3 or any(type(m) is not int or not 0 <= m <= 7 for m in masks):
        raise ValueError("Expected three three-bit masks")
    blank = _tx(proof, [0, 0, 0])
    marked = _tx(proof, [1, 2, 4])
    offsets = [i - 3 for i, (a, b) in enumerate(zip(blank, marked, strict=True)) if a != b]
    if len(offsets) != 3 or any(i < 0 or i % 4 for i in offsets):
        raise ValueError("Unexpected mask layout")
    result = bytearray(blank)
    for offset, mask in zip(offsets, masks):
        result[offset:offset + 4] = pack(">I", mask)
    if bytes(result) != _tx(proof, masks):
        raise ValueError("Generated envelope differs from SDK encoding")
    previews = []
    for i, award in enumerate(proof.get("awards", [])):
        if award is None:
            previews.append(None)
            continue
        # A registry read is unsigned. Encode the expected result from the
        # interpreted fields separately from the RPC response.
        query = (
            TransactionBuilder(Account(proof["admin"], 0), Network.TESTNET_NETWORK_PASSPHRASE,
                               base_fee=1000)
            .add_time_bounds(0, 0)
            .append_invoke_contract_function_op(proof["registry"], "award", [scval.to_uint32(i)])
            .build()
        )
        value = scval.to_struct({
            k: (scval.to_bytes(bytes.fromhex(v)) if k == "motion" else
                scval.to_bool(v) if isinstance(v, bool) else scval.to_uint32(v))
            for k, v in sorted(award.items())
        })
        previews.append({"query": query.to_xdr(), "expected": value.to_xdr()})
    return {"xdr": b64encode(result).decode("ascii"), "offsets": offsets, "awards": previews}
