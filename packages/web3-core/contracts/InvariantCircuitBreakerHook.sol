// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @title InvariantCircuitBreakerHook
/// @notice Runtime on-chain firewall enforcing synthesized protocol invariants with Shadow, Rate-Limit, and Hard-Revert modes.
contract InvariantCircuitBreakerHook {
    struct InvariantConfig {
        uint16 maxBlockOutflowBps;
        uint16 maxOracleDeviationBps;
        uint16 minCollateralRatioBps;
        uint8 enforcementMode;
        bool paused;
    }

    struct InvariantRule {
        bytes32 ruleId;
        string expression;
        uint256 threshold;
        bool active;
    }

    error UnauthorizedGuardian();
    error InvalidEnforcementMode();
    error ProtocolPaused();
    error InvariantViolated(bytes32 ruleId);

    event InvariantsConfigured(
        uint16 maxBlockOutflowBps,
        uint16 maxOracleDeviationBps,
        uint16 minCollateralRatioBps,
        uint8 enforcementMode
    );
    event InvariantRuleRegistered(bytes32 indexed ruleId, string expression, uint256 threshold);
    event GuardWarning(bytes32 indexed ruleId, uint8 enforcementMode);
    event EmergencyPaused(bytes32 indexed incidentHash, address indexed guardian);
    event Unpaused(address indexed guardian);

    uint8 public constant MODE_SHADOW = 0;
    uint8 public constant MODE_RATE_LIMIT = 1;
    uint8 public constant MODE_HARD_REVERT = 2;
    uint256 public constant BPS = 10000;

    bytes32 public constant RULE_MAX_OUTFLOW = keccak256("INV_MAX_BLOCK_OUTFLOW");
    bytes32 public constant RULE_ORACLE_DEVIATION = keccak256("INV_MAX_ORACLE_DEVIATION");
    bytes32 public constant RULE_COLLATERAL_RATIO = keccak256("INV_MIN_COLLATERAL_RATIO");

    address public guardian;
    InvariantConfig public config;
    mapping(bytes32 => InvariantRule) public rules;

    modifier onlyGuardian() {
        if (msg.sender != guardian) revert UnauthorizedGuardian();
        _;
    }

    constructor(address initialGuardian) {
        guardian = initialGuardian == address(0) ? msg.sender : initialGuardian;
        config = InvariantConfig({
            maxBlockOutflowBps: 500,
            maxOracleDeviationBps: 150,
            minCollateralRatioBps: 11500,
            enforcementMode: MODE_SHADOW,
            paused: false
        });
    }

    function configureInvariants(
        uint16 maxBlockOutflowBps,
        uint16 maxOracleDeviationBps,
        uint16 minCollateralRatioBps,
        uint8 enforcementMode
    ) external onlyGuardian {
        if (enforcementMode > MODE_HARD_REVERT) revert InvalidEnforcementMode();
        config.maxBlockOutflowBps = maxBlockOutflowBps;
        config.maxOracleDeviationBps = maxOracleDeviationBps;
        config.minCollateralRatioBps = minCollateralRatioBps;
        config.enforcementMode = enforcementMode;
        emit InvariantsConfigured(
            maxBlockOutflowBps,
            maxOracleDeviationBps,
            minCollateralRatioBps,
            enforcementMode
        );
    }

    function registerInvariantRule(
        bytes32 ruleId,
        string calldata expression,
        uint256 threshold
    ) external onlyGuardian {
        rules[ruleId] = InvariantRule({
            ruleId: ruleId,
            expression: expression,
            threshold: threshold,
            active: true
        });
        emit InvariantRuleRegistered(ruleId, expression, threshold);
    }

    function checkAndGuard(
        uint256 tvlBefore,
        uint256 outflowAmount,
        uint16 oracleDeviationBps,
        uint16 postCollateralRatioBps
    ) external returns (bool allowed, bytes32 violatedRule) {
        if (config.paused) {
            if (config.enforcementMode == MODE_HARD_REVERT) revert ProtocolPaused();
            emit GuardWarning(keccak256("PROTOCOL_PAUSED"), config.enforcementMode);
            return (false, keccak256("PROTOCOL_PAUSED"));
        }

        if (tvlBefore > 0 && outflowAmount * BPS > tvlBefore * config.maxBlockOutflowBps) {
            violatedRule = RULE_MAX_OUTFLOW;
        } else if (oracleDeviationBps > config.maxOracleDeviationBps) {
            violatedRule = RULE_ORACLE_DEVIATION;
        } else if (postCollateralRatioBps < config.minCollateralRatioBps) {
            violatedRule = RULE_COLLATERAL_RATIO;
        }

        if (violatedRule != bytes32(0)) {
            if (config.enforcementMode == MODE_HARD_REVERT) {
                revert InvariantViolated(violatedRule);
            }
            emit GuardWarning(violatedRule, config.enforcementMode);
            return (false, violatedRule);
        }

        return (true, bytes32(0));
    }

    function emergencyPause(bytes32 incidentHash) external onlyGuardian {
        config.paused = true;
        emit EmergencyPaused(incidentHash, msg.sender);
    }

    function unpause() external onlyGuardian {
        config.paused = false;
        emit Unpaused(msg.sender);
    }
}
