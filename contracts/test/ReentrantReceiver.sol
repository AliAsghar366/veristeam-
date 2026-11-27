// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IEscrowLike {
    function release(bytes32 id) external;
    function refund(bytes32 id) external;
    function fund(bytes32 id) external payable;
}

/// @notice Malicious payee: tries to re-enter the escrow while being paid. Test-only.
contract ReentrantReceiver {
    IEscrowLike public escrow;
    bytes32 public id;
    bool public attempted;
    bool public reentered;

    constructor(address escrow_) {
        escrow = IEscrowLike(escrow_);
    }

    function setTarget(bytes32 id_) external {
        id = id_;
    }

    function fundEscrow() external payable {
        escrow.fund{value: msg.value}(id);
    }

    receive() external payable {
        if (attempted) return;
        attempted = true;
        try escrow.release(id) { reentered = true; } catch {}
        try escrow.refund(id) { reentered = true; } catch {}
    }
}
