// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @title ERC7579PolicyGuard
/// @notice Deterministic off-LLM policy guard enforcing ERC-7579/ERC-7715 session constraints.
contract ERC7579PolicyGuard {
    struct SessionPolicy {
        address principal;
        uint256 maxPerTxUsdc;
        uint256 maxDailyUsdc;
        uint256 spentTodayUsdc;
        uint64 windowStart;
        uint64 expiresAt;
        uint16 maxSlippageBps;
        uint16 maxDrawdownBps;
        bool active;
    }

    error UnauthorizedPrincipal();
    error SessionRevoked();
    error SessionExpired();
    error PerTxLimitExceeded();
    error DailyVelocityExceeded();
    error SelectorNotAllowed();
    error SlippageTooHigh();
    error DrawdownCircuitTripped();
    error InvalidPolicyParams();

    event SessionPolicyInstalled(
        address indexed sessionKey,
        address indexed principal,
        uint256 maxPerTxUsdc,
        uint256 maxDailyUsdc,
        uint64 expiresAt
    );
    event TargetSelectorAllowed(
        address indexed sessionKey,
        address indexed target,
        bytes4 indexed selector,
        bool allowed
    );
    event SessionKeyRevoked(address indexed sessionKey, address indexed principal);
    event ExecutionValidated(
        address indexed sessionKey,
        address indexed target,
        bytes4 indexed selector,
        uint256 amountUsdc
    );

    uint64 public constant DAY_SECONDS = 86400;

    mapping(address => SessionPolicy) public sessions;
    mapping(address => mapping(address => mapping(bytes4 => bool))) public allowedTargetSelector;

    function installSessionPolicy(
        address sessionKey,
        uint256 maxPerTxUsdc,
        uint256 maxDailyUsdc,
        uint64 expiresAt,
        uint16 maxSlippageBps,
        uint16 maxDrawdownBps
    ) external {
        if (sessionKey == address(0) || maxPerTxUsdc == 0 || maxDailyUsdc < maxPerTxUsdc || expiresAt <= block.timestamp) {
            revert InvalidPolicyParams();
        }
        SessionPolicy storage existing = sessions[sessionKey];
        if (existing.principal != address(0) && existing.principal != msg.sender) {
            revert UnauthorizedPrincipal();
        }

        sessions[sessionKey] = SessionPolicy({
            principal: msg.sender,
            maxPerTxUsdc: maxPerTxUsdc,
            maxDailyUsdc: maxDailyUsdc,
            spentTodayUsdc: 0,
            windowStart: uint64(block.timestamp),
            expiresAt: expiresAt,
            maxSlippageBps: maxSlippageBps,
            maxDrawdownBps: maxDrawdownBps,
            active: true
        });

        emit SessionPolicyInstalled(sessionKey, msg.sender, maxPerTxUsdc, maxDailyUsdc, expiresAt);
    }

    function allowTargetSelector(
        address sessionKey,
        address target,
        bytes4 selector,
        bool allowed
    ) external {
        SessionPolicy storage policy = sessions[sessionKey];
        if (policy.principal != msg.sender) {
            revert UnauthorizedPrincipal();
        }
        allowedTargetSelector[sessionKey][target][selector] = allowed;
        emit TargetSelectorAllowed(sessionKey, target, selector, allowed);
    }

    function revokeSessionKey(address sessionKey) external {
        SessionPolicy storage policy = sessions[sessionKey];
        if (policy.principal != msg.sender) {
            revert UnauthorizedPrincipal();
        }
        policy.active = false;
        emit SessionKeyRevoked(sessionKey, msg.sender);
    }

    function validateExecution(
        address sessionKey,
        address target,
        bytes4 selector,
        uint256 amountUsdc,
        uint16 slippageBps,
        uint16 currentDrawdownBps
    ) external returns (bool) {
        SessionPolicy storage policy = sessions[sessionKey];
        if (!policy.active) {
            revert SessionRevoked();
        }
        if (block.timestamp > policy.expiresAt) {
            revert SessionExpired();
        }
        if (!allowedTargetSelector[sessionKey][target][selector]) {
            revert SelectorNotAllowed();
        }
        if (amountUsdc > policy.maxPerTxUsdc) {
            revert PerTxLimitExceeded();
        }
        if (slippageBps > policy.maxSlippageBps) {
            revert SlippageTooHigh();
        }
        if (currentDrawdownBps > policy.maxDrawdownBps) {
            revert DrawdownCircuitTripped();
        }

        if (block.timestamp >= policy.windowStart + DAY_SECONDS) {
            policy.windowStart = uint64(block.timestamp);
            policy.spentTodayUsdc = 0;
        }
        if (policy.spentTodayUsdc + amountUsdc > policy.maxDailyUsdc) {
            revert DailyVelocityExceeded();
        }

        policy.spentTodayUsdc += amountUsdc;
        emit ExecutionValidated(sessionKey, target, selector, amountUsdc);
        return true;
    }
}
