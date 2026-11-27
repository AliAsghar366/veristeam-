"""Compile contracts with solc (via py-solc-x) and export ABI + bytecode JSON.

Foundry (`forge build`) is the canonical toolchain; this script exists so the Python
backend and its EVM-level tests can consume the exact same sources without Foundry.

    python scripts/compile_contracts.py            # writes app/blockchain/abi/*.json
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import solcx

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "contracts" / "src"
OUT = ROOT / "app" / "blockchain" / "abi"
SOLC = "0.8.24"
NAMES = ["AgentRegistry", "EscrowManager", "PaymentStream", "VerificationRegistry"]


def compile_all() -> dict[str, dict]:
    solcx.install_solc(SOLC, show_progress=False)
    sources = [str(p) for p in SRC.rglob("*.sol")]
    out = solcx.compile_files(
        sources,
        output_values=["abi", "bin"],
        solc_version=SOLC,
        evm_version="paris",
        optimize=True,
        optimize_runs=200,
        base_path=str(SRC),
        allow_paths=str(SRC),
    )
    result: dict[str, dict] = {}
    for key, art in out.items():
        name = key.split(":")[-1]
        if name in NAMES:
            result[name] = {"abi": art["abi"], "bytecode": "0x" + art["bin"]}
    missing = set(NAMES) - set(result)
    if missing:
        sys.exit(f"missing artifacts: {missing}")
    return result


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name, art in compile_all().items():
        (OUT / f"{name}.json").write_text(json.dumps(art, indent=1) + "\n")
        print("wrote", OUT / f"{name}.json")


if __name__ == "__main__":
    main()
