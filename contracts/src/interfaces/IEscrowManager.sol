// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IEscrowManager {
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
        );

    function streamPayout(bytes32 id, uint256 amount) external;
}
