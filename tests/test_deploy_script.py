import importlib.util
from pathlib import Path

from web3 import EthereumTesterProvider, Web3

from app.blockchain import contracts as C


def test_deploy_script_wires_contracts():
    spec = importlib.util.spec_from_file_location("deploy_contracts", Path(__file__).resolve().parents[1] / "scripts/deploy_contracts.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    w3 = Web3(EthereumTesterProvider())
    rec = mod.deploy_all(w3, w3.eth.accounts[0], w3.eth.accounts[1], w3.eth.accounts[2], explorer="https://explorer-test.avax.network/c-chain")
    esc = w3.eth.contract(address=rec["contracts"]["EscrowManager"]["address"], abi=C.get_abi("EscrowManager"))
    assert esc.functions.streamModule().call() == rec["contracts"]["PaymentStream"]["address"]
    assert esc.functions.arbiter().call() == w3.eth.accounts[2]
    assert esc.functions.operators(w3.eth.accounts[1]).call() is True
    # the record carries addresses, deployment tx hashes (each confirmed by receipt) and explorer links
    assert set(rec["contracts"]) == {"EscrowManager", "PaymentStream", "VerificationRegistry", "AgentRegistry"}
    for name, c in rec["contracts"].items():
        assert w3.eth.get_transaction_receipt(c["deployment_tx"])["contractAddress"] == c["address"]
        assert c["explorer"].endswith("/address/" + c["address"]) and c["deployment_tx_explorer"].endswith("/tx/" + c["deployment_tx"])
    assert all(rec["verification"].values()) and rec["compiler"]["EscrowManager"]["evmVersion"] == "cancun"
    pf = mod.preflight(w3, w3.eth.accounts[0], w3.eth.chain_id, w3.eth.accounts[1], 86400)
    assert pf["gas_units"] > 1_000_000
    import pytest

    with pytest.raises(mod.DeployError):
        mod.preflight(w3, w3.eth.accounts[0], 43113, w3.eth.accounts[1], 86400)  # wrong chain id is refused
    import tempfile

    path = mod.write_record(rec, tempfile.mkdtemp())
    assert path.name == f"{rec['chain_id']}.json"


def test_onchain_demo_script_native_and_erc20_on_real_contracts():
    """The demonstration script is exercised end to end against the real contracts on an in-process EVM (a Fuji run needs funded keys)."""
    import importlib.util
    from pathlib import Path

    import solcx
    from eth_account import Account
    from web3 import EthereumTesterProvider, Web3

    def load(name):
        spec = importlib.util.spec_from_file_location(name, Path(__file__).resolve().parents[1] / f"scripts/{name}.py")
        m = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(m)
        return m

    deploy, demo = load("deploy_contracts"), load("fuji_demo")
    w3 = Web3(EthereumTesterProvider())
    op, payer = Account.create(), Account.create()
    for a in (op, payer):
        w3.eth.send_transaction({"from": w3.eth.accounts[0], "to": a.address, "value": 10**18})
    rec = deploy.deploy_all(w3, w3.eth.accounts[0], op.address)
    esc_addr = rec["contracts"]["EscrowManager"]["address"]
    provider = w3.eth.accounts[7]
    out = demo.run_demo(w3, esc_addr, op, payer, provider, 10**15, log=lambda *_: None)
    assert out["recipient_gained"] == 10**15 and [s["step"] for s in out["steps"]] == ["createEscrow", "fund", "startTask", "submitWork", "recordVerification", "authorizeSettlement", "release"]

    art = solcx.compile_files([str(Path(__file__).resolve().parents[1] / "contracts/test/MockERC20.sol")], output_values=["abi", "bin"], solc_version="0.8.24", evm_version="cancun")
    abi, code = next((v["abi"], "0x" + v["bin"]) for k, v in art.items() if k.endswith(":MockERC20"))
    tok = w3.eth.contract(address=w3.eth.wait_for_transaction_receipt(w3.eth.contract(abi=abi, bytecode=code).constructor().transact({"from": w3.eth.accounts[0]}))["contractAddress"], abi=abi)
    tok.functions.mint(payer.address, 10 * 10**6).transact({"from": w3.eth.accounts[0]})
    out2 = demo.run_demo(w3, esc_addr, op, payer, provider, 3 * 10**6, token=tok.address, log=lambda *_: None)
    assert out2["recipient_gained"] == 3 * 10**6 and out2["steps"][1]["step"] == "approve"
    assert tok.functions.balanceOf(provider).call() == 3 * 10**6
