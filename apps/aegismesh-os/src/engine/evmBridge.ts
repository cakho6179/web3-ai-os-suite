import {
  SANDBOX_ACCOUNTS,
  hashCanonicalPayload,
  type AddressHex,
  type AgentCard8004,
  type EvmDeploymentReceipt,
  type EvmExecutionReceipt,
  type EvmStatusSnapshot,
  type PolicyRule7579,
  type SandboxRole,
} from "@hackathon/web3-core";
import { LocalEvmRuntime } from "@hackathon/web3-core/evm";
import { getAddress, keccak256, toHex, type Hex } from "viem";

function toBytes32(label: string): Hex {
  return keccak256(toHex(label));
}

function normalizeSelector(selector: string): Hex {
  const cleaned = selector.trim().toLowerCase();
  if (/^0x[0-9a-f]{8}$/.test(cleaned)) {
    return cleaned as Hex;
  }
  return "0x00000000";
}

function toMicroUsdcBigInt(amountUsdc: number): bigint {
  return BigInt(Math.max(0, Math.round(amountUsdc * 1_000_000)));
}

function safeAddress(addr: string): AddressHex {
  return getAddress(addr.toLowerCase()) as AddressHex;
}

export interface EvmBridgeAddresses {
  policyGuard: AddressHex;
  conditionalEscrow: AddressHex;
  agentRegistry: AddressHex;
}

export interface EvmAgentReputationReadback {
  onChainId: number;
  completedTasks: number;
  failedTasks: number;
  cumulativeScore: number;
  lastUpdated: number;
}

export interface EvmBridgeSnapshot extends EvmStatusSnapshot {
  addresses: EvmBridgeAddresses;
  principalUsdcBalance: string;
  agentUsdcBalances: Record<string, string>;
  agentReputations: Record<number, EvmAgentReputationReadback>;
  deployments: EvmDeploymentReceipt[];
}

export class AegisEvmBridge {
  private runtime: LocalEvmRuntime | null = null;
  private addresses: EvmBridgeAddresses | null = null;
  private deployments: EvmDeploymentReceipt[] = [];
  private initPromise: Promise<void> | null = null;
  private readonly agentOnChainIds = new Map<string, number>();
  private readonly installedSessionKeys = new Set<string>();
  private seededAgentsRef: AgentCard8004[] = [];

  async ensureInitialized(
    policies: PolicyRule7579[],
    agents: AgentCard8004[]
  ): Promise<void> {
    if (this.runtime && this.addresses) return;
    if (!this.initPromise) {
      this.initPromise = this.bootstrap(policies, agents);
    }
    return this.initPromise;
  }

  private async bootstrap(
    policies: PolicyRule7579[],
    agents: AgentCard8004[]
  ): Promise<void> {
    const vm = await LocalEvmRuntime.create();

    const policyDeploy = await vm.deployContract({
      contractName: "ERC7579PolicyGuard",
      deployerRole: "principal",
    });
    const escrowDeploy = await vm.deployContract({
      contractName: "X402ConditionalEscrow",
      deployerRole: "principal",
    });
    const registryDeploy = await vm.deployContract({
      contractName: "ERC8004AgentRegistry",
      deployerRole: "principal",
    });

    const addresses: EvmBridgeAddresses = {
      policyGuard: safeAddress(policyDeploy.contractAddress),
      conditionalEscrow: safeAddress(escrowDeploy.contractAddress),
      agentRegistry: safeAddress(registryDeploy.contractAddress),
    };

    // Fund principal treasury with 10,000 USDC (10_000_000_000 micro-USDC)
    await vm.executeContract({
      contractName: "X402ConditionalEscrow",
      contractAddress: addresses.conditionalEscrow,
      callerRole: "principal",
      functionName: "depositMockUsdc",
      args: [safeAddress(SANDBOX_ACCOUNTS.principal), 10_000_000_000n],
    });

    // Install seeded ERC-7579 session policies (0x095ea7b3 is intentionally excluded)
    for (const policy of policies) {
      const sessionAddr = safeAddress(policy.sessionKey);
      if (this.installedSessionKeys.has(sessionAddr.toLowerCase())) continue;
      const parsedExpiry = Math.floor(Date.parse(policy.expiresAt) / 1000);
      const minFuture = vm.getBlockTimestamp() + 86_400 * 7;
      const expiresAt = BigInt(
        Number.isFinite(parsedExpiry) && parsedExpiry > vm.getBlockTimestamp()
          ? parsedExpiry
          : minFuture
      );

      await vm.executeContract({
        contractName: "ERC7579PolicyGuard",
        contractAddress: addresses.policyGuard,
        callerRole: "principal",
        functionName: "installSessionPolicy",
        args: [
          sessionAddr,
          BigInt(Math.max(1, Math.round(policy.maxPerTxUsdc * 1_000_000))),
          BigInt(Math.max(1, Math.round(policy.maxDailyUsdc * 1_000_000))),
          expiresAt,
          Math.max(0, Math.min(65535, Math.round(policy.maxSlippageBps))),
          Math.max(0, Math.min(65535, Math.round(policy.maxDrawdownBps))),
        ],
      });

      for (const target of policy.allowedTargets) {
        const targetAddr = safeAddress(target);
        for (const selector of policy.allowedSelectors) {
          const sel = normalizeSelector(selector);
          if (sel === "0x095ea7b3") continue;
          await vm.executeContract({
            contractName: "ERC7579PolicyGuard",
            contractAddress: addresses.policyGuard,
            callerRole: "principal",
            functionName: "allowTargetSelector",
            args: [sessionAddr, targetAddr, sel, true],
          });
        }
      }

      this.installedSessionKeys.add(sessionAddr.toLowerCase());
    }

    // Register seeded ERC-8004 agents on-chain
    this.seededAgentsRef = agents.map((a) => ({ ...a }));
    for (const agent of agents) {
      const regReceipt = await vm.executeContract({
        contractName: "ERC8004AgentRegistry",
        contractAddress: addresses.agentRegistry,
        callerRole: "principal",
        functionName: "registerAgent",
        args: [
          safeAddress(agent.operator),
          safeAddress(agent.principal),
          agent.endpoint,
          agent.kyaHash,
        ],
      });
      const onChainId =
        typeof regReceipt.returnData === "string" || typeof regReceipt.returnData === "number"
          ? Number(regReceipt.returnData)
          : agent.onChainId;
      this.agentOnChainIds.set(agent.id, onChainId);
    }

    this.runtime = vm;
    this.addresses = addresses;
    this.deployments = [policyDeploy, escrowDeploy, registryDeploy];
  }

  getAddresses(): EvmBridgeAddresses | null {
    return this.addresses;
  }

  async getBlockTimestamp(): Promise<number> {
    if (!this.runtime) return Math.floor(Date.now() / 1000);
    return this.runtime.getBlockTimestamp();
  }

  async installPolicyOnEvm(policy: PolicyRule7579): Promise<EvmExecutionReceipt | null> {
    if (!this.runtime || !this.addresses) return null;
    const sessionAddr = safeAddress(policy.sessionKey);
    // Avoid clobbering an already-revoked or existing primary session key in shared tests
    if (this.installedSessionKeys.has(sessionAddr.toLowerCase())) {
      return null;
    }
    const parsedExpiry = Math.floor(Date.parse(policy.expiresAt) / 1000);
    const minFuture = this.runtime.getBlockTimestamp() + 86_400 * 14;
    const expiresAt = BigInt(
      Number.isFinite(parsedExpiry) && parsedExpiry > this.runtime.getBlockTimestamp()
        ? parsedExpiry
        : minFuture
    );

    const receipt = await this.runtime.executeContract({
      contractName: "ERC7579PolicyGuard",
      contractAddress: this.addresses.policyGuard,
      callerRole: "principal",
      functionName: "installSessionPolicy",
      args: [
        sessionAddr,
        BigInt(Math.max(1, Math.round(policy.maxPerTxUsdc * 1_000_000))),
        BigInt(Math.max(1, Math.round(policy.maxDailyUsdc * 1_000_000))),
        expiresAt,
        Math.max(0, Math.min(65535, Math.round(policy.maxSlippageBps))),
        Math.max(0, Math.min(65535, Math.round(policy.maxDrawdownBps))),
      ],
    });

    for (const target of policy.allowedTargets) {
      const targetAddr = safeAddress(target);
      for (const selector of policy.allowedSelectors) {
        const sel = normalizeSelector(selector);
        if (sel === "0x095ea7b3") continue;
        await this.runtime.executeContract({
          contractName: "ERC7579PolicyGuard",
          contractAddress: this.addresses.policyGuard,
          callerRole: "principal",
          functionName: "allowTargetSelector",
          args: [sessionAddr, targetAddr, sel, true],
        });
      }
    }

    this.installedSessionKeys.add(sessionAddr.toLowerCase());
    return receipt;
  }

  async registerAgentOnEvm(agent: AgentCard8004): Promise<EvmExecutionReceipt> {
    if (!this.runtime || !this.addresses) {
      throw new Error("AegisEvmBridge not initialized");
    }
    const receipt = await this.runtime.executeContract({
      contractName: "ERC8004AgentRegistry",
      contractAddress: this.addresses.agentRegistry,
      callerRole: "principal",
      functionName: "registerAgent",
      args: [
        safeAddress(agent.operator),
        safeAddress(agent.principal),
        agent.endpoint,
        agent.kyaHash,
      ],
    });
    const onChainId =
      typeof receipt.returnData === "string" || typeof receipt.returnData === "number"
        ? Number(receipt.returnData)
        : agent.onChainId;
    this.agentOnChainIds.set(agent.id, onChainId);
    this.seededAgentsRef.push({ ...agent, onChainId });
    return receipt;
  }

  async validatePolicyOnEvm(params: {
    sessionKey: AddressHex;
    target: AddressHex;
    selector: string;
    amountUsdc: number;
    slippageBps: number;
    currentDrawdownBps: number;
    callerRole?: SandboxRole;
  }): Promise<EvmExecutionReceipt> {
    if (!this.runtime || !this.addresses) {
      throw new Error("AegisEvmBridge not initialized");
    }
    return this.runtime.executeContract({
      contractName: "ERC7579PolicyGuard",
      contractAddress: this.addresses.policyGuard,
      callerRole: params.callerRole ?? "principal",
      functionName: "validateExecution",
      staticCall: false,
      args: [
        safeAddress(params.sessionKey),
        safeAddress(params.target),
        normalizeSelector(params.selector),
        toMicroUsdcBigInt(params.amountUsdc),
        Math.max(0, Math.min(65535, Math.round(params.slippageBps))),
        Math.max(0, Math.min(65535, Math.round(params.currentDrawdownBps))),
      ],
    });
  }

  async revokeSessionOnEvm(sessionKey: AddressHex): Promise<EvmExecutionReceipt> {
    if (!this.runtime || !this.addresses) {
      throw new Error("AegisEvmBridge not initialized");
    }
    return this.runtime.executeContract({
      contractName: "ERC7579PolicyGuard",
      contractAddress: this.addresses.policyGuard,
      callerRole: "principal",
      functionName: "revokeSessionKey",
      args: [safeAddress(sessionKey)],
    });
  }

  async openEscrowOnEvm(params: {
    escrowId: string;
    workflowId: string;
    deliverableSpecHash: Hex;
    amountMicroUsdc: number;
    deadlineSecondsFromNow?: number;
    verifier?: AddressHex;
  }): Promise<EvmExecutionReceipt> {
    if (!this.runtime || !this.addresses) {
      throw new Error("AegisEvmBridge not initialized");
    }
    const escrowKey = toBytes32(params.escrowId);
    const workflowHash = toBytes32(params.workflowId);
    const deadline = BigInt(
      this.runtime.getBlockTimestamp() + (params.deadlineSecondsFromNow ?? 3600)
    );
    const verifierAddr = safeAddress(params.verifier ?? SANDBOX_ACCOUNTS.verifier);

    return this.runtime.executeContract({
      contractName: "X402ConditionalEscrow",
      contractAddress: this.addresses.conditionalEscrow,
      callerRole: "principal",
      functionName: "openEscrow",
      args: [
        escrowKey,
        workflowHash,
        params.deliverableSpecHash,
        BigInt(params.amountMicroUsdc),
        deadline,
        verifierAddr,
      ],
    });
  }

  async releaseEscrowWithSplitOnEvm(params: {
    escrowId: string;
    proofHash: Hex;
    splits: Array<{ recipient: AddressHex; bps: number }>;
  }): Promise<EvmExecutionReceipt> {
    if (!this.runtime || !this.addresses) {
      throw new Error("AegisEvmBridge not initialized");
    }
    const formattedSplits = params.splits.map((s) => ({
      recipient: safeAddress(s.recipient),
      bps: s.bps,
    }));

    return this.runtime.executeContract({
      contractName: "X402ConditionalEscrow",
      contractAddress: this.addresses.conditionalEscrow,
      callerRole: "verifier",
      functionName: "releaseWithSplit",
      args: [toBytes32(params.escrowId), params.proofHash, formattedSplits],
    });
  }

  async refundEscrowOnEvm(params: {
    escrowId: string;
    failureReason: string;
  }): Promise<EvmExecutionReceipt> {
    if (!this.runtime || !this.addresses) {
      throw new Error("AegisEvmBridge not initialized");
    }
    return this.runtime.executeContract({
      contractName: "X402ConditionalEscrow",
      contractAddress: this.addresses.conditionalEscrow,
      callerRole: "verifier",
      functionName: "refundOnVerificationFailure",
      args: [
        toBytes32(params.escrowId),
        hashCanonicalPayload({ reason: params.failureReason }),
      ],
    });
  }

  async recordFeedbackOnEvm(params: {
    agentId: string;
    fallbackOnChainId?: number;
    receiptTag: string;
    scoreDelta: number;
    success: boolean;
  }): Promise<EvmExecutionReceipt> {
    if (!this.runtime || !this.addresses) {
      throw new Error("AegisEvmBridge not initialized");
    }
    const onChainId =
      this.agentOnChainIds.get(params.agentId) ?? params.fallbackOnChainId ?? 1;
    return this.runtime.executeContract({
      contractName: "ERC8004AgentRegistry",
      contractAddress: this.addresses.agentRegistry,
      callerRole: "verifier",
      functionName: "recordVerifiedFeedback",
      args: [
        BigInt(onChainId),
        toBytes32(params.receiptTag),
        Math.max(-32768, Math.min(32767, Math.round(params.scoreDelta))),
        params.success,
      ],
    });
  }

  async readUsdcBalance(account: AddressHex): Promise<string> {
    if (!this.runtime || !this.addresses) return "0";
    const receipt = await this.runtime.readContract({
      contractName: "X402ConditionalEscrow",
      contractAddress: this.addresses.conditionalEscrow,
      functionName: "usdcBalance",
      args: [safeAddress(account)],
    });
    return receipt.returnData !== undefined ? String(receipt.returnData) : "0";
  }

  async getEvmStatusSnapshot(agents: AgentCard8004[]): Promise<EvmBridgeSnapshot> {
    if (!this.runtime || !this.addresses) {
      await this.ensureInitialized([], agents);
    }
    const vm = this.runtime!;
    const addresses = this.addresses!;
    const base = vm.getStatus();

    const principalUsdcBalance = await this.readUsdcBalance(SANDBOX_ACCOUNTS.principal);
    const agentUsdcBalances: Record<string, string> = {};
    const agentReputations: Record<number, EvmAgentReputationReadback> = {};

    const seenAgents = agents.length > 0 ? agents : this.seededAgentsRef;
    for (const agent of seenAgents) {
      agentUsdcBalances[agent.id] = await this.readUsdcBalance(agent.operator);
      const onChainId = this.agentOnChainIds.get(agent.id) ?? agent.onChainId;
      const repReceipt = await vm.readContract({
        contractName: "ERC8004AgentRegistry",
        contractAddress: addresses.agentRegistry,
        functionName: "getReputation",
        args: [BigInt(onChainId)],
      });
      if (repReceipt.status === "SUCCESS" && repReceipt.returnData && typeof repReceipt.returnData === "object") {
        const raw = repReceipt.returnData as Record<string, unknown>;
        agentReputations[onChainId] = {
          onChainId,
          completedTasks: Number(raw.completedTasks ?? 0),
          failedTasks: Number(raw.failedTasks ?? 0),
          cumulativeScore: Number(raw.cumulativeScore ?? 1000),
          lastUpdated: Number(raw.lastUpdated ?? 0),
        };
      }
    }

    return {
      ...base,
      addresses,
      principalUsdcBalance,
      agentUsdcBalances,
      agentReputations,
      deployments: this.deployments,
    };
  }
}
