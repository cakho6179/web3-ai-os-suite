// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @title GuardedERC4626Vault
/// @notice Role-separated ERC-4626 curated vault enforcing Timelock caps, Sentinel emergency revocations, and risk proof anchoring.
contract GuardedERC4626Vault {
    struct MarketAllocation {
        bytes32 marketId;
        uint256 supplyCap;
        uint256 allocated;
        uint256 pendingCap;
        uint64 pendingCapValidAt;
        bool active;
    }

    error UnauthorizedRole();
    error TimelockNotElapsed();
    error NoPendingCap();
    error SupplyCapExceeded();
    error InsufficientAllocation();
    error MinLiquidityFloorBreached();
    error InvalidAmount();

    event CapSubmitted(bytes32 indexed marketId, uint256 newCap, uint64 validAt);
    event CapAccepted(bytes32 indexed marketId, uint256 activeCap);
    event EmergencyCapRevoked(bytes32 indexed marketId, address indexed sentinel);
    event Reallocated(bytes32 indexed fromMarket, bytes32 indexed toMarket, uint256 amount);
    event RiskProofAnchored(
        bytes32 indexed proofHash,
        bytes32 indexed stressScenarioHash,
        uint256 projectedBadDebtAfter
    );

    uint256 public constant BPS = 10000;

    address public owner;
    address public curator;
    address public allocator;
    address public sentinel;
    uint64 public timelockSeconds;
    uint16 public minInstantLiquidityBps;
    uint256 public totalAssetsManaged;
    uint256 public totalSharesSupply;
    uint256 public idleLiquidity;

    mapping(bytes32 => MarketAllocation) public markets;
    mapping(bytes32 => bytes32) public anchoredProofs;

    constructor(
        address _owner,
        address _curator,
        address _allocator,
        address _sentinel,
        uint64 _timelockSeconds,
        uint16 _minInstantLiquidityBps
    ) {
        owner = _owner;
        curator = _curator;
        allocator = _allocator;
        sentinel = _sentinel;
        timelockSeconds = _timelockSeconds;
        minInstantLiquidityBps = _minInstantLiquidityBps;
    }

    function submitCap(bytes32 marketId, uint256 newCap) external {
        if (msg.sender != curator && msg.sender != owner) revert UnauthorizedRole();
        MarketAllocation storage m = markets[marketId];
        m.marketId = marketId;
        m.pendingCap = newCap;
        m.pendingCapValidAt = uint64(block.timestamp) + timelockSeconds;
        emit CapSubmitted(marketId, newCap, m.pendingCapValidAt);
    }

    function acceptCap(bytes32 marketId) external {
        MarketAllocation storage m = markets[marketId];
        if (m.pendingCapValidAt == 0) revert NoPendingCap();
        if (block.timestamp < m.pendingCapValidAt) revert TimelockNotElapsed();
        m.supplyCap = m.pendingCap;
        m.pendingCap = 0;
        m.pendingCapValidAt = 0;
        m.active = true;
        emit CapAccepted(marketId, m.supplyCap);
    }

    function revokeCapEmergency(bytes32 marketId) external {
        if (msg.sender != sentinel && msg.sender != owner) revert UnauthorizedRole();
        MarketAllocation storage m = markets[marketId];
        m.supplyCap = 0;
        m.pendingCap = 0;
        m.pendingCapValidAt = 0;
        emit EmergencyCapRevoked(marketId, msg.sender);
    }

    function reallocate(bytes32 fromMarket, bytes32 toMarket, uint256 amount) external {
        if (msg.sender != allocator && msg.sender != sentinel && msg.sender != owner) {
            revert UnauthorizedRole();
        }
        if (amount == 0) revert InvalidAmount();

        if (fromMarket == bytes32(0)) {
            if (idleLiquidity < amount) revert MinLiquidityFloorBreached();
            uint256 nextIdle = idleLiquidity - amount;
            if (totalAssetsManaged > 0 && nextIdle * BPS < totalAssetsManaged * minInstantLiquidityBps) {
                revert MinLiquidityFloorBreached();
            }
            idleLiquidity = nextIdle;
        } else {
            MarketAllocation storage src = markets[fromMarket];
            if (src.allocated < amount) revert InsufficientAllocation();
            src.allocated -= amount;
        }

        if (toMarket == bytes32(0)) {
            idleLiquidity += amount;
        } else {
            MarketAllocation storage dst = markets[toMarket];
            if (dst.allocated + amount > dst.supplyCap) revert SupplyCapExceeded();
            dst.allocated += amount;
        }

        emit Reallocated(fromMarket, toMarket, amount);
    }

    function anchorRiskProof(
        bytes32 proofHash,
        bytes32 stressScenarioHash,
        uint256 projectedBadDebtAfter
    ) external {
        if (msg.sender != curator && msg.sender != sentinel && msg.sender != owner) {
            revert UnauthorizedRole();
        }
        anchoredProofs[proofHash] = stressScenarioHash;
        emit RiskProofAnchored(proofHash, stressScenarioHash, projectedBadDebtAfter);
    }

    function convertToShares(uint256 assets) public view returns (uint256) {
        if (totalSharesSupply == 0 || totalAssetsManaged == 0) return assets;
        return (assets * totalSharesSupply) / totalAssetsManaged;
    }

    function convertToAssets(uint256 shares) public view returns (uint256) {
        if (totalSharesSupply == 0 || totalAssetsManaged == 0) return shares;
        return (shares * totalAssetsManaged) / totalSharesSupply;
    }
}
