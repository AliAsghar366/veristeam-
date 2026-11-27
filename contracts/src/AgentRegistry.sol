// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Operable} from "./lib/Common.sol";

/// @title AgentRegistry
/// @notice Anchors agent identities (by hashed backend id) to wallets and metadata hashes.
/// Identity is NOT proof that the agent's code or runtime is trustworthy.
contract AgentRegistry is Operable {
    enum Status { NONE, PENDING, ACTIVE, SUSPENDED, INACTIVE }

    struct Agent {
        address wallet;
        bytes32 metadataHash;
        Status status;
        uint64 registeredAt;
    }

    mapping(bytes32 => Agent) public agents;

    event AgentRegistered(bytes32 indexed agentId, address indexed wallet, bytes32 metadataHash, Status status);
    event AgentStatusChanged(bytes32 indexed agentId, Status previous, Status current);
    event AgentMetadataUpdated(bytes32 indexed agentId, bytes32 metadataHash);

    error AlreadyRegistered();
    error UnknownAgent();
    error InvalidStatus();

    constructor(address initialOwner, address initialOperator) Operable(initialOwner, initialOperator) {}

    function registerAgent(bytes32 agentId, address wallet, bytes32 metadataHash, Status status)
        external
        onlyOperator
        whenNotPaused
    {
        if (agentId == bytes32(0) || wallet == address(0)) revert InvalidStatus();
        if (status == Status.NONE) revert InvalidStatus();
        if (agents[agentId].status != Status.NONE) revert AlreadyRegistered();
        agents[agentId] = Agent(wallet, metadataHash, status, uint64(block.timestamp));
        emit AgentRegistered(agentId, wallet, metadataHash, status);
    }

    function setStatus(bytes32 agentId, Status status) external onlyOperator whenNotPaused {
        Agent storage a = agents[agentId];
        if (a.status == Status.NONE) revert UnknownAgent();
        if (status == Status.NONE) revert InvalidStatus();
        Status previous = a.status;
        a.status = status;
        emit AgentStatusChanged(agentId, previous, status);
    }

    function updateMetadata(bytes32 agentId, bytes32 metadataHash) external onlyOperator whenNotPaused {
        Agent storage a = agents[agentId];
        if (a.status == Status.NONE) revert UnknownAgent();
        a.metadataHash = metadataHash;
        emit AgentMetadataUpdated(agentId, metadataHash);
    }

    function isActive(bytes32 agentId) external view returns (bool) {
        return agents[agentId].status == Status.ACTIVE;
    }
}
