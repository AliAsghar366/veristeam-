// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @notice Minimal, dependency-free access control / pause / reentrancy primitives.
/// Kept in-repo so the contracts compile without external submodules.

abstract contract Ownable {
    address public owner;
    address public pendingOwner;

    event OwnershipTransferStarted(address indexed previousOwner, address indexed newOwner);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    error NotOwner();
    error ZeroAddress();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor(address initialOwner) {
        if (initialOwner == address(0)) revert ZeroAddress();
        owner = initialOwner;
        emit OwnershipTransferred(address(0), initialOwner);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        pendingOwner = newOwner;
        emit OwnershipTransferStarted(owner, newOwner);
    }

    function acceptOwnership() external {
        if (msg.sender != pendingOwner) revert NotOwner();
        emit OwnershipTransferred(owner, msg.sender);
        owner = msg.sender;
        pendingOwner = address(0);
    }
}

abstract contract Pausable is Ownable {
    bool public paused;

    event Paused(address indexed by);
    event Unpaused(address indexed by);

    error ContractPaused();

    modifier whenNotPaused() {
        if (paused) revert ContractPaused();
        _;
    }

    function pause() external onlyOwner {
        paused = true;
        emit Paused(msg.sender);
    }

    function unpause() external onlyOwner {
        paused = false;
        emit Unpaused(msg.sender);
    }
}

/// @notice Operators are backend-controlled accounts allowed to drive lifecycle transitions.
/// They can NEVER move funds anywhere but the escrow's recorded payer / provider.
abstract contract Operable is Pausable {
    mapping(address => bool) public operators;

    event OperatorSet(address indexed operator, bool enabled);

    error NotOperator();

    modifier onlyOperator() {
        if (!operators[msg.sender]) revert NotOperator();
        _;
    }

    constructor(address initialOwner, address initialOperator) Ownable(initialOwner) {
        if (initialOperator != address(0)) {
            operators[initialOperator] = true;
            emit OperatorSet(initialOperator, true);
        }
    }

    function setOperator(address operator, bool enabled) external onlyOwner {
        operators[operator] = enabled;
        emit OperatorSet(operator, enabled);
    }
}

abstract contract ReentrancyGuard {
    uint256 private _guard = 1;

    error Reentrancy();

    modifier nonReentrant() {
        if (_guard == 2) revert Reentrancy();
        _guard = 2;
        _;
        _guard = 1;
    }
}
