// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Operable} from "./lib/Common.sol";

/// @title VerificationRegistry
/// @notice Records proof references for task verifications. Each proof is bound to a unique
/// (task, execution) pair and an artifact hash may only ever be associated with one task,
/// preventing replay and cross-task reuse.
contract VerificationRegistry is Operable {
    enum Status { NONE, PENDING, VERIFIED, REJECTED, EXPIRED, DISPUTED }

    struct Record {
        bytes32 taskId;
        bytes32 executionId;
        bytes32 artifactHash;
        Status status;
        uint64 recordedAt;
    }

    mapping(bytes32 => Record) public records; // verificationId => record
    mapping(bytes32 => bool) public executionUsed; // keccak(taskId, executionId)
    mapping(bytes32 => bytes32) public artifactTask; // artifactHash => taskId

    event VerificationRecorded(
        bytes32 indexed verificationId, bytes32 indexed taskId, bytes32 executionId, bytes32 artifactHash, Status status
    );
    event VerificationStatusChanged(bytes32 indexed verificationId, Status previous, Status current);

    error AlreadyRecorded();
    error ProofReplay();
    error UnknownVerification();
    error InvalidArgument();
    error InvalidTransition();

    constructor(address initialOwner, address initialOperator) Operable(initialOwner, initialOperator) {}

    function recordVerification(
        bytes32 verificationId,
        bytes32 taskId,
        bytes32 executionId,
        bytes32 artifactHash,
        Status status
    ) external onlyOperator whenNotPaused {
        if (verificationId == bytes32(0) || taskId == bytes32(0) || executionId == bytes32(0)) {
            revert InvalidArgument();
        }
        if (status == Status.NONE || status == Status.PENDING) revert InvalidArgument();
        if (records[verificationId].status != Status.NONE) revert AlreadyRecorded();

        bytes32 key = keccak256(abi.encode(taskId, executionId));
        if (executionUsed[key]) revert ProofReplay();
        if (artifactHash != bytes32(0)) {
            bytes32 bound = artifactTask[artifactHash];
            if (bound != bytes32(0) && bound != taskId) revert ProofReplay();
            artifactTask[artifactHash] = taskId;
        }
        executionUsed[key] = true;
        records[verificationId] = Record(taskId, executionId, artifactHash, status, uint64(block.timestamp));
        emit VerificationRecorded(verificationId, taskId, executionId, artifactHash, status);
    }

    /// @notice A recorded result may only move to DISPUTED.
    function markDisputed(bytes32 verificationId) external onlyOperator whenNotPaused {
        Record storage r = records[verificationId];
        if (r.status == Status.NONE) revert UnknownVerification();
        if (r.status != Status.VERIFIED && r.status != Status.REJECTED) revert InvalidTransition();
        Status previous = r.status;
        r.status = Status.DISPUTED;
        emit VerificationStatusChanged(verificationId, previous, Status.DISPUTED);
    }
}
