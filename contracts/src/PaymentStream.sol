// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Operable, ReentrancyGuard} from "./lib/Common.sol";
import {IEscrowManager} from "./interfaces/IEscrowManager.sol";

/// @title PaymentStream
/// @notice Authorizes metered payment sessions against a stream-mode escrow.
/// Consumption is metered off-chain; only cumulative checkpoints are settled on-chain,
/// so there is never a transaction per millisecond of compute. The contract guarantees
/// cumulative settlement can never exceed the authorized limit, checkpoints are strictly
/// sequential (no duplicate settlement) and the sum of all stream limits never exceeds
/// the escrow deposit.
contract PaymentStream is Operable, ReentrancyGuard {
    enum Status { NONE, ACTIVE, STOPPED }

    struct Stream {
        bytes32 escrowId;
        uint256 rate; // base units per metering unit (informational, enforced off-chain)
        uint256 authorizedLimit;
        uint256 settled; // cumulative amount paid out
        uint64 nonce; // last accepted checkpoint number
        Status status;
    }

    IEscrowManager public immutable escrow;
    mapping(bytes32 => Stream) public streams;
    mapping(bytes32 => uint256) public allocated; // escrowId => sum of active (limit - settled) + settled

    event StreamCreated(bytes32 indexed streamId, bytes32 indexed escrowId, uint256 rate, uint256 authorizedLimit);
    event StreamCheckpoint(bytes32 indexed streamId, uint64 nonce, uint256 cumulative, uint256 delta);
    event StreamStopped(bytes32 indexed streamId, uint256 settled);

    error StreamExists();
    error UnknownStream();
    error NotActive();
    error NotStreamMode();
    error InvalidArgument();
    error OverLimit();
    error BadNonce();
    error NotAuthorized();
    error ExceedsEscrow();

    constructor(address initialOwner, address initialOperator, IEscrowManager escrow_)
        Operable(initialOwner, initialOperator)
    {
        if (address(escrow_) == address(0)) revert InvalidArgument();
        escrow = escrow_;
    }

    function createStream(bytes32 streamId, bytes32 escrowId, uint256 rate, uint256 authorizedLimit)
        external
        onlyOperator
        whenNotPaused
    {
        if (streamId == bytes32(0) || authorizedLimit == 0) revert InvalidArgument();
        if (streams[streamId].status != Status.NONE) revert StreamExists();
        (, , uint256 amount, , , , , bool streamMode) = escrow.escrowInfo(escrowId);
        if (amount == 0) revert InvalidArgument();
        if (!streamMode) revert NotStreamMode();
        if (allocated[escrowId] + authorizedLimit > amount) revert ExceedsEscrow();
        allocated[escrowId] += authorizedLimit;
        streams[streamId] = Stream(escrowId, rate, authorizedLimit, 0, 0, Status.ACTIVE);
        emit StreamCreated(streamId, escrowId, rate, authorizedLimit);
    }

    /// @param cumulative total consumed amount (all-time) the operator is settling up to.
    /// @param nonce must equal the previous nonce + 1.
    function checkpoint(bytes32 streamId, uint256 cumulative, uint64 nonce)
        external
        onlyOperator
        nonReentrant
        whenNotPaused
    {
        Stream storage s = streams[streamId];
        if (s.status == Status.NONE) revert UnknownStream();
        if (s.status != Status.ACTIVE) revert NotActive();
        if (nonce != s.nonce + 1) revert BadNonce();
        if (cumulative <= s.settled) revert InvalidArgument();
        if (cumulative > s.authorizedLimit) revert OverLimit();

        uint256 delta = cumulative - s.settled;
        // effects before interaction
        s.settled = cumulative;
        s.nonce = nonce;
        emit StreamCheckpoint(streamId, nonce, cumulative, delta);
        escrow.streamPayout(s.escrowId, delta);
    }

    /// @notice Stops a stream; unsettled authorization is released back to the escrow allocation.
    function stopStream(bytes32 streamId) external whenNotPaused {
        Stream storage s = streams[streamId];
        if (s.status == Status.NONE) revert UnknownStream();
        if (s.status != Status.ACTIVE) revert NotActive();
        (address payer, address provider,,,,,,) = escrow.escrowInfo(s.escrowId);
        if (msg.sender != payer && msg.sender != provider && !operators[msg.sender]) revert NotAuthorized();
        s.status = Status.STOPPED;
        allocated[s.escrowId] -= (s.authorizedLimit - s.settled);
        emit StreamStopped(streamId, s.settled);
    }
}
