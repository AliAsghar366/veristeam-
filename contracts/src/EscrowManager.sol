// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Operable, ReentrancyGuard} from "./lib/Common.sol";
import {IERC20Minimal} from "./interfaces/IERC20Minimal.sol";

/// @title EscrowManager
/// @notice Holds native-asset deposits for agent tasks and enforces the escrow lifecycle:
///   CREATED -> FUNDED -> TASK_IN_PROGRESS -> AWAITING_VERIFICATION -> VERIFIED
///   -> SETTLEMENT_AUTHORIZED -> RELEASED
/// with alternative paths REJECTED / DISPUTED -> RESOLUTION and REFUNDED.
///
/// A provider can never release funds by claiming completion: release requires the
/// operator-driven VERIFIED -> SETTLEMENT_AUTHORIZED transition. Operators can only
/// drive state; funds only ever go to the recorded payer / provider.
///
/// Assets: the chain's native coin (AVAX on Avalanche) when `token == address(0)`, or an ERC-20
/// (e.g. Fuji test USDC). ERC-20 deposits are pulled with transferFrom (the payer must approve first)
/// and fee-on-transfer / rebasing tokens are rejected by an exact balance-delta check.
/// Every escrow is associated with a backend task id. Use testnet assets only for the hackathon prototype.
contract EscrowManager is Operable, ReentrancyGuard {
    enum Status {
        NONE,
        CREATED,
        FUNDED,
        TASK_IN_PROGRESS,
        AWAITING_VERIFICATION,
        VERIFIED,
        SETTLEMENT_AUTHORIZED,
        RELEASED,
        REJECTED,
        DISPUTED,
        RESOLUTION,
        REFUNDED,
        CANCELLED
    }

    struct Escrow {
        address payer;
        address provider;
        address token; // address(0) = native coin
        bytes32 taskId;
        uint256 amount;
        uint256 released;
        uint256 refunded;
        uint64 deadline;
        uint64 statusAt;
        Status status;
        bool streamMode;
        bytes32 artifactHash;
    }

    mapping(bytes32 => Escrow) private _escrows;

    address public streamModule;
    /// @notice Account allowed to resolve disputes (defaults to the owner; set to a dedicated key in production).
    address public arbiter;
    /// @notice Seconds a provider has to dispute a REJECTED result before the payer may refund.
    uint64 public disputeWindow;

    event EscrowCreated(
        bytes32 indexed id,
        address indexed payer,
        address indexed provider,
        bytes32 taskId,
        address token,
        uint256 amount,
        uint64 deadline,
        bool streamMode
    );
    event EscrowFunded(bytes32 indexed id, address indexed payer, address token, uint256 amount);
    event StatusChanged(bytes32 indexed id, Status previous, Status current);
    event PaymentReleased(bytes32 indexed id, address indexed provider, uint256 providerAmount, uint256 payerAmount);
    event PaymentRefunded(bytes32 indexed id, address indexed payer, uint256 amount);
    event DisputeOpened(bytes32 indexed id, address indexed by, bytes32 reason);
    event DisputeResolved(bytes32 indexed id, uint256 providerAmount, uint256 payerAmount);
    event StreamPayout(bytes32 indexed id, address indexed provider, uint256 amount);
    event StreamModuleSet(address indexed module);
    event ArbiterSet(address indexed arbiter);

    error EscrowExists();
    error UnknownEscrow();
    error InvalidArgument();
    error InvalidTransition(Status current);
    error NotAuthorized();
    error WrongAmount();
    error DeadlinePassed();
    error DeadlineNotPassed();
    error DisputeWindowOpen();
    error TransferFailed();
    error NotStreamMode();
    error ExceedsEscrow();
    error NotArbiter();

    constructor(address initialOwner, address initialOperator, uint64 disputeWindow_)
        Operable(initialOwner, initialOperator)
    {
        disputeWindow = disputeWindow_;
        arbiter = initialOwner;
    }

    // ---------------------------------------------------------------- admin

    function setStreamModule(address module) external onlyOwner {
        streamModule = module;
        emit StreamModuleSet(module);
    }

    function setArbiter(address newArbiter) external onlyOwner {
        if (newArbiter == address(0)) revert ZeroAddress();
        arbiter = newArbiter;
        emit ArbiterSet(newArbiter);
    }

    function setDisputeWindow(uint64 seconds_) external onlyOwner {
        disputeWindow = seconds_;
    }

    // ---------------------------------------------------------------- views

    function escrowInfo(bytes32 id)
        external
        view
        returns (
            address payer,
            address provider,
            uint256 amount,
            uint256 released,
            uint256 refunded,
            uint64 deadline,
            uint8 status,
            bool streamMode
        )
    {
        Escrow storage e = _escrows[id];
        return (e.payer, e.provider, e.amount, e.released, e.refunded, e.deadline, uint8(e.status), e.streamMode);
    }

    function statusOf(bytes32 id) external view returns (Status) {
        return _escrows[id].status;
    }

    function artifactOf(bytes32 id) external view returns (bytes32) {
        return _escrows[id].artifactHash;
    }

    /// @notice Asset and task association of an escrow.
    function escrowAsset(bytes32 id) external view returns (address token, bytes32 taskId) {
        Escrow storage e = _escrows[id];
        return (e.token, e.taskId);
    }

    // ------------------------------------------------------------- lifecycle

    function createEscrow(
        bytes32 id,
        bytes32 taskId,
        address payer,
        address provider,
        address token,
        uint256 amount,
        uint64 deadline,
        bool streamMode
    ) external onlyOperator whenNotPaused {
        if (id == bytes32(0) || taskId == bytes32(0) || payer == address(0) || provider == address(0) || payer == provider) {
            revert InvalidArgument();
        }
        if (amount == 0 || deadline <= block.timestamp) revert InvalidArgument();
        if (_escrows[id].status != Status.NONE) revert EscrowExists();

        if (token != address(0) && token.code.length == 0) revert InvalidArgument(); // not a contract
        _escrows[id] = Escrow({
            payer: payer,
            provider: provider,
            token: token,
            taskId: taskId,
            amount: amount,
            released: 0,
            refunded: 0,
            deadline: deadline,
            statusAt: uint64(block.timestamp),
            status: Status.CREATED,
            streamMode: streamMode,
            artifactHash: bytes32(0)
        });
        emit EscrowCreated(id, payer, provider, taskId, token, amount, deadline, streamMode);
        emit StatusChanged(id, Status.NONE, Status.CREATED);
    }

    /// @notice Payer deposits exactly the agreed amount (native: send value; ERC-20: approve first). Only the recorded payer may fund.
    function fund(bytes32 id) external payable nonReentrant whenNotPaused {
        Escrow storage e = _get(id);
        if (msg.sender != e.payer) revert NotAuthorized();
        if (e.status != Status.CREATED) revert InvalidTransition(e.status);
        if (block.timestamp >= e.deadline) revert DeadlinePassed();
        if (e.token == address(0)) {
            if (msg.value != e.amount) revert WrongAmount();
        } else {
            if (msg.value != 0) revert WrongAmount();
            uint256 before_ = IERC20Minimal(e.token).balanceOf(address(this));
            _tokenCall(e.token, abi.encodeWithSelector(0x23b872dd, msg.sender, address(this), e.amount)); // transferFrom
            if (IERC20Minimal(e.token).balanceOf(address(this)) - before_ != e.amount) revert WrongAmount(); // fee-on-transfer
        }
        _setStatus(id, e, Status.FUNDED);
        emit EscrowFunded(id, msg.sender, e.token, e.amount);
    }

    /// @notice Cancels an escrow that was never funded (payer or operator). Nothing is held, nothing moves.
    function cancel(bytes32 id) external whenNotPaused {
        Escrow storage e = _get(id);
        if (msg.sender != e.payer && !operators[msg.sender]) revert NotAuthorized();
        if (e.status != Status.CREATED) revert InvalidTransition(e.status);
        _setStatus(id, e, Status.CANCELLED);
    }

    function startTask(bytes32 id) external onlyOperator whenNotPaused {
        Escrow storage e = _get(id);
        if (e.status != Status.FUNDED) revert InvalidTransition(e.status);
        _setStatus(id, e, Status.TASK_IN_PROGRESS);
    }

    function submitWork(bytes32 id, bytes32 artifactHash) external onlyOperator whenNotPaused {
        Escrow storage e = _get(id);
        if (e.status != Status.TASK_IN_PROGRESS) revert InvalidTransition(e.status);
        if (block.timestamp > e.deadline) revert DeadlinePassed();
        e.artifactHash = artifactHash;
        _setStatus(id, e, Status.AWAITING_VERIFICATION);
    }

    function recordVerification(bytes32 id, bool ok) external onlyOperator whenNotPaused {
        Escrow storage e = _get(id);
        if (e.status != Status.AWAITING_VERIFICATION) revert InvalidTransition(e.status);
        _setStatus(id, e, ok ? Status.VERIFIED : Status.REJECTED);
    }

    function authorizeSettlement(bytes32 id) external onlyOperator whenNotPaused {
        Escrow storage e = _get(id);
        if (e.status != Status.VERIFIED) revert InvalidTransition(e.status);
        _setStatus(id, e, Status.SETTLEMENT_AUTHORIZED);
    }

    /// @notice Pays the provider (fixed mode) or returns unstreamed funds to the payer (stream mode).
    /// Callable by payer, provider or operator, but only once settlement is authorized.
    function release(bytes32 id) external nonReentrant whenNotPaused {
        Escrow storage e = _get(id);
        if (msg.sender != e.payer && msg.sender != e.provider && !operators[msg.sender]) revert NotAuthorized();
        if (e.status != Status.SETTLEMENT_AUTHORIZED) revert InvalidTransition(e.status);

        uint256 remaining = e.amount - e.released - e.refunded;
        uint256 providerAmount;
        uint256 payerAmount;
        if (e.streamMode) {
            payerAmount = remaining; // provider already paid through stream checkpoints
        } else {
            providerAmount = remaining;
        }

        // effects
        e.released += providerAmount;
        e.refunded += payerAmount;
        _setStatus(id, e, Status.RELEASED);
        emit PaymentReleased(id, e.provider, providerAmount, payerAmount);

        // interactions
        _send(e.token, e.provider, providerAmount);
        _send(e.token, e.payer, payerAmount);
    }

    /// @notice Returns the unreleased balance to the payer when:
    ///  - the task deadline passed without settlement being authorized, or
    ///  - the result was REJECTED and the provider's dispute window elapsed.
    function refund(bytes32 id) external nonReentrant whenNotPaused {
        Escrow storage e = _get(id);
        if (msg.sender != e.payer && !operators[msg.sender]) revert NotAuthorized();

        Status s = e.status;
        if (s == Status.REJECTED) {
            if (block.timestamp < uint256(e.statusAt) + disputeWindow) revert DisputeWindowOpen();
        } else if (s == Status.FUNDED || s == Status.TASK_IN_PROGRESS || s == Status.AWAITING_VERIFICATION) {
            if (block.timestamp <= e.deadline) revert DeadlineNotPassed();
        } else {
            revert InvalidTransition(s);
        }

        uint256 amount = e.amount - e.released - e.refunded;
        e.refunded += amount;
        _setStatus(id, e, Status.REFUNDED);
        emit PaymentRefunded(id, e.payer, amount);
        _send(e.token, e.payer, amount);
    }

    function openDispute(bytes32 id, bytes32 reason) external whenNotPaused {
        Escrow storage e = _get(id);
        // Operators relay disputes on behalf of authenticated parties (the backend verifies wallet ownership).
        if (msg.sender != e.payer && msg.sender != e.provider && !operators[msg.sender]) revert NotAuthorized();
        Status s = e.status;
        if (s != Status.TASK_IN_PROGRESS && s != Status.AWAITING_VERIFICATION && s != Status.REJECTED) {
            revert InvalidTransition(s);
        }
        _setStatus(id, e, Status.DISPUTED);
        emit DisputeOpened(id, msg.sender, reason);
    }

    /// @notice Arbiter splits the unreleased balance between provider and payer.
    function resolveDispute(bytes32 id, uint256 providerAmount) external nonReentrant whenNotPaused {
        if (msg.sender != arbiter) revert NotArbiter();
        Escrow storage e = _get(id);
        if (e.status != Status.DISPUTED) revert InvalidTransition(e.status);
        uint256 remaining = e.amount - e.released - e.refunded;
        if (providerAmount > remaining) revert ExceedsEscrow();
        uint256 payerAmount = remaining - providerAmount;

        e.released += providerAmount;
        e.refunded += payerAmount;
        _setStatus(id, e, providerAmount == 0 ? Status.REFUNDED : Status.RESOLUTION);
        emit DisputeResolved(id, providerAmount, payerAmount);
        if (payerAmount > 0) emit PaymentRefunded(id, e.payer, payerAmount);

        _send(e.token, e.provider, providerAmount);
        _send(e.token, e.payer, payerAmount);
    }

    /// @notice Called by PaymentStream to pay a settled checkpoint to the provider.
    function streamPayout(bytes32 id, uint256 amount) external nonReentrant whenNotPaused {
        if (msg.sender != streamModule || streamModule == address(0)) revert NotAuthorized();
        Escrow storage e = _get(id);
        if (!e.streamMode) revert NotStreamMode();
        Status s = e.status;
        if (s != Status.FUNDED && s != Status.TASK_IN_PROGRESS && s != Status.AWAITING_VERIFICATION) {
            revert InvalidTransition(s);
        }
        if (amount == 0 || amount > e.amount - e.released - e.refunded) revert ExceedsEscrow();
        e.released += amount;
        emit StreamPayout(id, e.provider, amount);
        _send(e.token, e.provider, amount);
    }

    // ------------------------------------------------------------- internals

    function _get(bytes32 id) private view returns (Escrow storage e) {
        e = _escrows[id];
        if (e.status == Status.NONE) revert UnknownEscrow();
    }

    function _setStatus(bytes32 id, Escrow storage e, Status next) private {
        Status previous = e.status;
        e.status = next;
        e.statusAt = uint64(block.timestamp);
        emit StatusChanged(id, previous, next);
    }

    function _send(address token, address to, uint256 amount) private {
        if (amount == 0) return;
        if (token == address(0)) {
            (bool ok,) = to.call{value: amount}("");
            if (!ok) revert TransferFailed();
        } else {
            _tokenCall(token, abi.encodeWithSelector(0xa9059cbb, to, amount)); // transfer
        }
    }

    /// @dev Low-level ERC-20 call tolerant of tokens that return nothing (USDT-style) but strict on `false`.
    function _tokenCall(address token, bytes memory data) private {
        (bool ok, bytes memory ret) = token.call(data);
        if (!ok || (ret.length != 0 && !abi.decode(ret, (bool)))) revert TransferFailed();
    }
}
