// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @title X402ConditionalEscrow
/// @notice Conditional escrow and multi-hop revenue split layer binding HTTP x402 payments to verifiable delivery.
contract X402ConditionalEscrow {
    enum EscrowStatus {
        None,
        Locked,
        Released,
        Refunded,
        Disputed
    }

    struct EscrowOrder {
        address payer;
        bytes32 workflowHash;
        bytes32 deliverableSpecHash;
        uint256 amountUsdc;
        uint64 deadline;
        address verifier;
        EscrowStatus status;
        bytes32 proofHash;
    }

    struct PayoutSplit {
        address recipient;
        uint16 bps;
    }

    error EscrowAlreadyExists();
    error EscrowNotLocked();
    error UnauthorizedVerifier();
    error UnauthorizedPayer();
    error InvalidAmount();
    error InvalidDeadline();
    error InvalidSplits();
    error InsufficientBalance();

    event EscrowOpened(
        bytes32 indexed escrowId,
        address indexed payer,
        bytes32 workflowHash,
        uint256 amountUsdc,
        address verifier
    );
    event EscrowReleased(bytes32 indexed escrowId, bytes32 proofHash, uint256 amountUsdc);
    event SplitDistributed(bytes32 indexed escrowId, address indexed recipient, uint256 amountUsdc, uint16 bps);
    event EscrowRefunded(bytes32 indexed escrowId, address indexed payer, bytes32 failureReasonHash, uint256 amountUsdc);
    event DisputeRaised(bytes32 indexed escrowId, address indexed payer);

    uint16 public constant TOTAL_BPS = 10000;

    mapping(bytes32 => EscrowOrder) public orders;
    mapping(address => uint256) public usdcBalance;

    function depositMockUsdc(address account, uint256 amount) external {
        if (amount == 0) revert InvalidAmount();
        usdcBalance[account] += amount;
    }

    function openEscrow(
        bytes32 escrowId,
        bytes32 workflowHash,
        bytes32 deliverableSpecHash,
        uint256 amountUsdc,
        uint64 deadline,
        address verifier
    ) external {
        if (orders[escrowId].status != EscrowStatus.None) revert EscrowAlreadyExists();
        if (amountUsdc == 0) revert InvalidAmount();
        if (deadline <= block.timestamp) revert InvalidDeadline();
        if (verifier == address(0)) revert UnauthorizedVerifier();
        if (usdcBalance[msg.sender] < amountUsdc) revert InsufficientBalance();

        usdcBalance[msg.sender] -= amountUsdc;

        orders[escrowId] = EscrowOrder({
            payer: msg.sender,
            workflowHash: workflowHash,
            deliverableSpecHash: deliverableSpecHash,
            amountUsdc: amountUsdc,
            deadline: deadline,
            verifier: verifier,
            status: EscrowStatus.Locked,
            proofHash: bytes32(0)
        });

        emit EscrowOpened(escrowId, msg.sender, workflowHash, amountUsdc, verifier);
    }

    function releaseWithSplit(
        bytes32 escrowId,
        bytes32 proofHash,
        PayoutSplit[] calldata splits
    ) external {
        EscrowOrder storage order = orders[escrowId];
        if (order.status != EscrowStatus.Locked) revert EscrowNotLocked();
        if (msg.sender != order.verifier) revert UnauthorizedVerifier();
        if (splits.length == 0) revert InvalidSplits();

        uint256 totalBps = 0;
        for (uint256 i = 0; i < splits.length; i++) {
            if (splits[i].recipient == address(0)) revert InvalidSplits();
            totalBps += splits[i].bps;
        }
        if (totalBps != TOTAL_BPS) revert InvalidSplits();

        order.status = EscrowStatus.Released;
        order.proofHash = proofHash;

        uint256 remaining = order.amountUsdc;
        for (uint256 i = 0; i < splits.length; i++) {
            uint256 payout;
            if (i == 0) {
                // Allocate base share later; track exact remainder cleanly on last item.
                payout = (order.amountUsdc * splits[i].bps) / TOTAL_BPS;
            } else if (i == splits.length - 1) {
                payout = remaining;
            } else {
                payout = (order.amountUsdc * splits[i].bps) / TOTAL_BPS;
            }
            if (splits.length == 1) {
                payout = order.amountUsdc;
            }
            remaining -= payout;
            usdcBalance[splits[i].recipient] += payout;
            emit SplitDistributed(escrowId, splits[i].recipient, payout, splits[i].bps);
        }

        emit EscrowReleased(escrowId, proofHash, order.amountUsdc);
    }

    function refundOnVerificationFailure(bytes32 escrowId, bytes32 failureReasonHash) external {
        EscrowOrder storage order = orders[escrowId];
        if (order.status != EscrowStatus.Locked) revert EscrowNotLocked();
        if (msg.sender != order.verifier) revert UnauthorizedVerifier();

        order.status = EscrowStatus.Refunded;
        order.proofHash = failureReasonHash;
        usdcBalance[order.payer] += order.amountUsdc;

        emit EscrowRefunded(escrowId, order.payer, failureReasonHash, order.amountUsdc);
    }

    function raiseDispute(bytes32 escrowId) external {
        EscrowOrder storage order = orders[escrowId];
        if (order.status != EscrowStatus.Locked) revert EscrowNotLocked();
        if (msg.sender != order.payer) revert UnauthorizedPayer();

        order.status = EscrowStatus.Disputed;
        emit DisputeRaised(escrowId, msg.sender);
    }
}
