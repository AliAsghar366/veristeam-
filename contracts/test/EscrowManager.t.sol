// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {EscrowManager} from "../src/EscrowManager.sol";
import {PaymentStream} from "../src/PaymentStream.sol";
import {VerificationRegistry} from "../src/VerificationRegistry.sol";
import {IEscrowManager} from "../src/interfaces/IEscrowManager.sol";
import {Operable} from "../src/lib/Common.sol";
import {ReentrantReceiver} from "./ReentrantReceiver.sol";
import {MockERC20} from "./MockERC20.sol";

contract EscrowManagerTest is Test {
    EscrowManager esc;
    PaymentStream stream;
    VerificationRegistry verif;
    address owner = address(0xA11CE);
    address operator = address(0x0BEE);
    address payer = address(0xBAD1);
    address provider = address(0xF00D);
    address stranger = address(0xDEAD);
    bytes32 constant ID = keccak256("escrow-1");
    uint256 constant AMOUNT = 1 ether;

    function setUp() public {
        esc = new EscrowManager(owner, operator, 1 days);
        stream = new PaymentStream(owner, operator, IEscrowManager(address(esc)));
        verif = new VerificationRegistry(owner, operator);
        vm.prank(owner);
        esc.setStreamModule(address(stream));
        vm.deal(payer, 10 ether);
        vm.deal(provider, 1 ether);
    }

    function _create(bytes32 id, bool streamMode) internal {
        vm.prank(operator);
        esc.createEscrow(id, keccak256(abi.encode("task", id)), payer, provider, address(0), AMOUNT, uint64(block.timestamp + 7 days), streamMode);
    }

    function _fund(bytes32 id) internal {
        vm.prank(payer);
        esc.fund{value: AMOUNT}(id);
    }

    function _authorize(bytes32 id) internal {
        vm.startPrank(operator);
        esc.startTask(id);
        esc.submitWork(id, keccak256("artifact"));
        esc.recordVerification(id, true);
        esc.authorizeSettlement(id);
        vm.stopPrank();
    }

    function test_FullLifecyclePaysProviderOnce() public {
        _create(ID, false);
        _fund(ID);
        assertEq(address(esc).balance, AMOUNT);
        _authorize(ID);
        uint256 before_ = provider.balance;
        vm.prank(operator);
        esc.release(ID);
        assertEq(provider.balance - before_, AMOUNT);
        assertEq(address(esc).balance, 0);
        vm.prank(operator);
        vm.expectRevert();
        esc.release(ID); // duplicate settlement
    }

    function test_OnlyPayerFundsAndExactAmount() public {
        _create(ID, false);
        vm.deal(stranger, 2 ether);
        vm.prank(stranger);
        vm.expectRevert(EscrowManager.NotAuthorized.selector);
        esc.fund{value: AMOUNT}(ID);
        vm.prank(payer);
        vm.expectRevert(EscrowManager.WrongAmount.selector);
        esc.fund{value: AMOUNT - 1}(ID);
    }

    function test_ProviderCannotReleaseByClaimingCompletion() public {
        _create(ID, false);
        _fund(ID);
        vm.prank(provider);
        vm.expectRevert();
        esc.release(ID);
        vm.prank(provider);
        vm.expectRevert(Operable.NotOperator.selector);
        esc.authorizeSettlement(ID);
        vm.prank(provider);
        vm.expectRevert(Operable.NotOperator.selector);
        esc.recordVerification(ID, true);
    }

    function test_StrangerCannotReleaseOrRefund() public {
        _create(ID, false);
        _fund(ID);
        _authorize(ID);
        vm.startPrank(stranger);
        vm.expectRevert(EscrowManager.NotAuthorized.selector);
        esc.release(ID);
        vm.expectRevert(EscrowManager.NotAuthorized.selector);
        esc.refund(ID);
        vm.stopPrank();
    }

    function test_InvalidTransitionsRevert() public {
        _create(ID, false);
        vm.prank(operator);
        vm.expectRevert();
        esc.startTask(ID); // not funded
        _fund(ID);
        vm.prank(operator);
        vm.expectRevert();
        esc.submitWork(ID, bytes32(0)); // not started
    }

    function test_RefundAfterDeadlineAndRejectionWindow() public {
        _create(ID, false);
        _fund(ID);
        vm.prank(payer);
        vm.expectRevert(EscrowManager.DeadlineNotPassed.selector);
        esc.refund(ID);
        vm.warp(block.timestamp + 8 days);
        uint256 before_ = payer.balance;
        vm.prank(payer);
        esc.refund(ID);
        assertEq(payer.balance - before_, AMOUNT);

        bytes32 id2 = keccak256("escrow-2");
        _create(id2, false);
        _fund(id2);
        vm.startPrank(operator);
        esc.startTask(id2);
        esc.submitWork(id2, bytes32(uint256(1)));
        esc.recordVerification(id2, false);
        vm.stopPrank();
        vm.prank(payer);
        vm.expectRevert(EscrowManager.DisputeWindowOpen.selector);
        esc.refund(id2);
        vm.warp(block.timestamp + 1 days + 1);
        vm.prank(payer);
        esc.refund(id2);
    }

    function test_DisputeResolutionSplit() public {
        _create(ID, false);
        _fund(ID);
        vm.prank(operator);
        esc.startTask(ID);
        vm.prank(provider);
        esc.openDispute(ID, keccak256("why"));
        vm.prank(operator);
        vm.expectRevert(EscrowManager.NotArbiter.selector);
        esc.resolveDispute(ID, 1);
        uint256 p0 = provider.balance;
        uint256 q0 = payer.balance;
        vm.prank(owner); // arbiter defaults to the owner
        esc.resolveDispute(ID, 0.4 ether);
        assertEq(provider.balance - p0, 0.4 ether);
        assertEq(payer.balance - q0, 0.6 ether);
    }

    function test_CancelOnlyUnfunded() public {
        _create(ID, false);
        vm.prank(stranger);
        vm.expectRevert(EscrowManager.NotAuthorized.selector);
        esc.cancel(ID);
        vm.prank(payer);
        esc.cancel(ID);
        vm.prank(payer);
        vm.expectRevert();
        esc.fund{value: AMOUNT}(ID);
        bytes32 id2 = keccak256("e2");
        _create(id2, false);
        _fund(id2);
        vm.prank(payer);
        vm.expectRevert();
        esc.cancel(id2);
    }

    function test_PauseBlocksStateChanges() public {
        _create(ID, false);
        vm.prank(owner);
        esc.pause();
        vm.prank(payer);
        vm.expectRevert();
        esc.fund{value: AMOUNT}(ID);
        vm.prank(owner);
        esc.unpause();
        _fund(ID);
    }

    function test_ReentrancyCannotDoublePay() public {
        ReentrantReceiver attacker = new ReentrantReceiver(address(esc));
        vm.prank(operator);
        esc.createEscrow(ID, keccak256("t"), payer, address(attacker), address(0), AMOUNT, uint64(block.timestamp + 7 days), false);
        _fund(ID);
        bytes32 other = keccak256("bystander");
        vm.prank(operator);
        esc.createEscrow(other, keccak256("t2"), payer, provider, address(0), 5 ether, uint64(block.timestamp + 7 days), false);
        vm.prank(payer);
        esc.fund{value: 5 ether}(other);
        _authorize(ID);
        vm.prank(operator);
        esc.release(ID);
        assertTrue(attacker.attempted());
        assertFalse(attacker.reentered());
        assertEq(address(attacker).balance, AMOUNT);
        assertEq(address(esc).balance, 5 ether);
    }

    function test_StreamCheckpointsLimitsAndNonces() public {
        bytes32 eid = keccak256("stream-escrow");
        vm.prank(operator);
        esc.createEscrow(eid, keccak256("t3"), payer, provider, address(0), 10 ether, uint64(block.timestamp + 7 days), true);
        vm.prank(payer);
        esc.fund{value: 10 ether}(eid);
        bytes32 sid = keccak256("stream-1");
        vm.startPrank(operator);
        stream.createStream(sid, eid, 1, 6 ether);
        vm.expectRevert(PaymentStream.ExceedsEscrow.selector);
        stream.createStream(keccak256("s2"), eid, 1, 5 ether); // sum of limits > deposit
        uint256 before_ = provider.balance;
        stream.checkpoint(sid, 2 ether, 1);
        assertEq(provider.balance - before_, 2 ether);
        vm.expectRevert(PaymentStream.BadNonce.selector);
        stream.checkpoint(sid, 3 ether, 1); // duplicate settlement
        vm.expectRevert(PaymentStream.OverLimit.selector);
        stream.checkpoint(sid, 6 ether + 1, 2); // overspending
        vm.stopPrank();
        vm.prank(stranger);
        vm.expectRevert();
        stream.checkpoint(sid, 3 ether, 2);
    }

    function test_VerificationReplayBlocked() public {
        vm.startPrank(operator);
        verif.recordVerification(keccak256("v1"), keccak256("t1"), keccak256("x1"), keccak256("art"), VerificationRegistry.Status.VERIFIED);
        vm.expectRevert(VerificationRegistry.ProofReplay.selector);
        verif.recordVerification(keccak256("v3"), keccak256("t2"), keccak256("x9"), keccak256("art"), VerificationRegistry.Status.VERIFIED);
        vm.stopPrank();
    }

    function test_Erc20EscrowLockedThenReleasedAndTaskAssociated() public {
        MockERC20 usdc = new MockERC20();
        usdc.mint(payer, 100e6);
        bytes32 tid = keccak256("usdc-task");
        vm.prank(operator);
        esc.createEscrow(ID, tid, payer, provider, address(usdc), 25e6, uint64(block.timestamp + 7 days), false);
        (address tok, bytes32 task) = esc.escrowAsset(ID);
        assertEq(tok, address(usdc));
        assertEq(task, tid);
        vm.prank(payer);
        vm.expectRevert(EscrowManager.TransferFailed.selector); // not approved
        esc.fund(ID);
        vm.startPrank(payer);
        usdc.approve(address(esc), 25e6);
        esc.fund(ID);
        vm.stopPrank();
        assertEq(usdc.balanceOf(address(esc)), 25e6);
        _authorize(ID);
        vm.prank(operator);
        esc.release(ID);
        assertEq(usdc.balanceOf(provider), 25e6);
    }

    function test_FeeOnTransferTokenRejected() public {
        MockERC20 usdc = new MockERC20();
        usdc.mint(payer, 100e6);
        usdc.setFeeBps(100);
        vm.prank(operator);
        esc.createEscrow(ID, keccak256("t"), payer, provider, address(usdc), 10e6, uint64(block.timestamp + 7 days), false);
        vm.startPrank(payer);
        usdc.approve(address(esc), 10e6);
        vm.expectRevert(EscrowManager.WrongAmount.selector);
        esc.fund(ID);
        vm.stopPrank();
    }
}
