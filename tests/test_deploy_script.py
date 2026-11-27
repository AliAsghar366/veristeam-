import importlib.util
from pathlib import Path

from web3 import EthereumTesterProvider, Web3

from app.blockchain import contracts as C


def test_deploy_script_wires_contracts():
    spec = importlib.util.spec_from_file_location("deploy_contracts", Path(__file__).resolve().parents[1] / "scripts/deploy_contracts.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    w3 = Web3(EthereumTesterProvider())
    addrs = mod.deploy_all(w3, w3.eth.accounts[0], w3.eth.accounts[1], w3.eth.accounts[2])
    esc = w3.eth.contract(address=addrs["ESCROW_MANAGER_ADDRESS"], abi=C.get_abi("EscrowManager"))
    assert esc.functions.streamModule().call() == addrs["PAYMENT_STREAM_ADDRESS"]
    assert esc.functions.arbiter().call() == w3.eth.accounts[2]
    assert esc.functions.operators(w3.eth.accounts[1]).call() is True
