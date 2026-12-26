export const SAMPLE_VULNERABLE_SOLIDITY = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @title VulnerableVaultDemo
/// @notice Intentionally flawed contract for SentinelTwin solc + bytecode auditing.
contract VulnerableVaultDemo {
    mapping(address => uint256) public balances;
    address public owner;
    address public implementation;
    uint256 public withdrawCap;

    constructor() {
        owner = msg.sender;
    }

    function deposit() external payable {
        unchecked {
            balances[msg.sender] += msg.value;
        }
    }

    function setWithdrawCap(uint256 newCap) external {
        withdrawCap = newCap;
    }

    function emergencyWithdraw(uint256 amount) external {
        require(tx.origin == owner, "not owner");
        (bool ok, ) = msg.sender.call{value: amount}("");
        require(ok, "transfer failed");
        balances[msg.sender] -= amount;
    }

    function executePlugin(bytes calldata data) external returns (bytes memory) {
        (bool ok, bytes memory ret) = implementation.delegatecall(data);
        require(ok, "delegate failed");
        return ret;
    }

    function destroy(address payable recipient) external {
        require(tx.origin == owner, "not owner");
        selfdestruct(recipient);
    }
}
`;

export const SAMPLE_CLEAN_SOLIDITY = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @title CleanGuardedVault
/// @notice Hardened vault following CEI, explicit access control, and reentrancy guard.
contract CleanGuardedVault {
    error Unauthorized();
    error ReentrantCall();
    error InsufficientBalance();

    mapping(address => uint256) public balances;
    address public immutable owner;
    uint256 public withdrawCap;
    bool private _locked;

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    modifier nonReentrant() {
        if (_locked) revert ReentrantCall();
        _locked = true;
        _;
        _locked = false;
    }

    constructor(uint256 initialCap) {
        owner = msg.sender;
        withdrawCap = initialCap;
    }

    function deposit() external payable {
        balances[msg.sender] += msg.value;
    }

    function setWithdrawCap(uint256 newCap) external onlyOwner {
        withdrawCap = newCap;
    }

    function withdraw(uint256 amount) external nonReentrant {
        uint256 bal = balances[msg.sender];
        if (amount > bal || amount > withdrawCap) revert InsufficientBalance();
        balances[msg.sender] = bal - amount;
        (bool ok, ) = msg.sender.call{value: amount}("");
        require(ok, "transfer failed");
    }
}
`;
