// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @title ERC8004AgentRegistry
/// @notice Trustless identity, Know-Your-Agent (KYA) binding, reputation, and validation registry for AI agents.
contract ERC8004AgentRegistry {
    struct AgentIdentity {
        uint256 agentId;
        address operator;
        address principal;
        string agentCardUri;
        bytes32 kyaHash;
        bool active;
    }

    struct ReputationSummary {
        uint64 completedTasks;
        uint64 failedTasks;
        int256 cumulativeScore;
        uint64 lastUpdated;
    }

    error AgentNotFound();
    error InvalidOperator();
    error InvalidPrincipal();
    error FeedbackAlreadyRecorded();

    event AgentRegistered(
        uint256 indexed agentId,
        address indexed operator,
        address indexed principal,
        bytes32 kyaHash,
        string agentCardUri
    );
    event VerifiedFeedbackRecorded(
        uint256 indexed agentId,
        bytes32 indexed escrowReceiptHash,
        int16 scoreDelta,
        bool success
    );
    event ValidationProofAnchored(
        uint256 indexed agentId,
        bytes32 indexed taskHash,
        bytes32 proofHash
    );

    uint256 public nextAgentId = 1;
    mapping(uint256 => AgentIdentity) public agents;
    mapping(uint256 => ReputationSummary) private reputations;
    mapping(bytes32 => bool) public consumedReceipts;
    mapping(uint256 => mapping(bytes32 => bytes32)) public taskProofs;

    function registerAgent(
        address operator,
        address principal,
        string calldata agentCardUri,
        bytes32 kyaHash
    ) external returns (uint256 agentId) {
        if (operator == address(0)) revert InvalidOperator();
        if (principal == address(0)) revert InvalidPrincipal();

        agentId = nextAgentId++;
        agents[agentId] = AgentIdentity({
            agentId: agentId,
            operator: operator,
            principal: principal,
            agentCardUri: agentCardUri,
            kyaHash: kyaHash,
            active: true
        });
        reputations[agentId] = ReputationSummary({
            completedTasks: 0,
            failedTasks: 0,
            cumulativeScore: 1000,
            lastUpdated: uint64(block.timestamp)
        });

        emit AgentRegistered(agentId, operator, principal, kyaHash, agentCardUri);
    }

    function recordVerifiedFeedback(
        uint256 agentId,
        bytes32 escrowReceiptHash,
        int16 scoreDelta,
        bool success
    ) external {
        if (!agents[agentId].active) revert AgentNotFound();
        if (consumedReceipts[escrowReceiptHash]) revert FeedbackAlreadyRecorded();

        consumedReceipts[escrowReceiptHash] = true;
        ReputationSummary storage rep = reputations[agentId];
        if (success) {
            rep.completedTasks += 1;
        } else {
            rep.failedTasks += 1;
        }
        rep.cumulativeScore += int256(scoreDelta);
        rep.lastUpdated = uint64(block.timestamp);

        emit VerifiedFeedbackRecorded(agentId, escrowReceiptHash, scoreDelta, success);
    }

    function anchorValidationProof(
        uint256 agentId,
        bytes32 taskHash,
        bytes32 proofHash
    ) external {
        if (!agents[agentId].active) revert AgentNotFound();
        taskProofs[agentId][taskHash] = proofHash;
        emit ValidationProofAnchored(agentId, taskHash, proofHash);
    }

    function getReputation(uint256 agentId) external view returns (ReputationSummary memory) {
        if (!agents[agentId].active) revert AgentNotFound();
        return reputations[agentId];
    }
}
