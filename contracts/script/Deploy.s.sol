// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Script, console2} from "forge-std/Script.sol";
import {AgentRegistry} from "../src/AgentRegistry.sol";
import {EscrowManager} from "../src/EscrowManager.sol";
import {PaymentStream} from "../src/PaymentStream.sol";
import {VerificationRegistry} from "../src/VerificationRegistry.sol";
import {IEscrowManager} from "../src/interfaces/IEscrowManager.sol";

/// @notice Foundry deployment (Avalanche Fuji):
///   forge script script/Deploy.s.sol --rpc-url fuji --broadcast --private-key $DEPLOYER_PRIVATE_KEY
/// Environment: OPERATOR_ADDRESS (required), ARBITER_ADDRESS (optional), DISPUTE_WINDOW_SECONDS (optional, default 86400).
/// Compiled for the Cancun EVM (foundry.toml). Testnet only; contracts are unaudited.
contract Deploy is Script {
    function run() external {
        address operator = vm.envAddress("OPERATOR_ADDRESS");
        address arbiter = vm.envOr("ARBITER_ADDRESS", address(0));
        uint64 window = uint64(vm.envOr("DISPUTE_WINDOW_SECONDS", uint256(86400)));
        require(block.chainid == 43113 || vm.envOr("ALLOW_ANY_CHAIN", false), "expected Avalanche Fuji (43113)");

        vm.startBroadcast();
        address owner = msg.sender;
        EscrowManager escrow = new EscrowManager(owner, operator, window);
        PaymentStream stream = new PaymentStream(owner, operator, IEscrowManager(address(escrow)));
        VerificationRegistry verification = new VerificationRegistry(owner, operator);
        AgentRegistry registry = new AgentRegistry(owner, operator);
        escrow.setStreamModule(address(stream));
        if (arbiter != address(0) && arbiter != owner) escrow.setArbiter(arbiter);
        vm.stopBroadcast();

        console2.log("EscrowManager", address(escrow));
        console2.log("PaymentStream", address(stream));
        console2.log("VerificationRegistry", address(verification));
        console2.log("AgentRegistry", address(registry));
    }
}
