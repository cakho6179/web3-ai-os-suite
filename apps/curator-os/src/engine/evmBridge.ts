import {
  SANDBOX_ACCOUNTS,
  hashCanonicalPayload,
  type AddressHex,
} from "@hackathon/web3-core";
import { LocalEvmRuntime } from "@hackathon/web3-core/evm";
import type { Hex } from "viem";
import type {
  CuratorEvmStatus,
  EvmMarketSnapshot,
  EvmTxReceipt,
} from "../shared/types.js";

const USDC_SCALE = 1_000_000n;
const ZERO_BYTES32: Hex = `0x${"0".repeat(64)}`;
const DEFAULT_TIMELOCK_SECONDS = 86_400;
const DEFAULT_MIN_LIQUIDITY_BPS = 1_500;

export interface SeedMarketCap {
  marketId: string;
  supplyCapUsd: number;
}

function toMarketKey(marketId: string): Hex {
  return hashCanonicalPayload({ marketId });
}

function toTokenAmount(usd: number): bigint {
  return BigInt(Math.max(0, Math.round(usd))) * USDC_SCALE;
}

function fromTokenAmount(raw: unknown): number {
  if (typeof raw === "bigint") {
    return Number(raw / USDC_SCALE);
  }
  if (typeof raw === "string") {
    try {
      return Number(BigInt(raw) / USDC_SCALE);
    } catch {
      return Number(raw) || 0;
    }
  }
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return Math.round(raw / Number(USDC_SCALE));
  }
  return 0;
}

export class CuratorEvmBridge {
  private runtime: LocalEvmRuntime | null = null;
  private vaultAddress: AddressHex | null = null;
  private initPromise: Promise<void> | null = null;
  private readonly trackedMarkets = new Map<string, Hex>();
  private readonly anchoredProofHashes = new Map<Hex, Hex>();

  async ensureInitialized(seedMarkets: SeedMarketCap[] = []): Promise<AddressHex> {
    if (this.runtime && this.vaultAddress) {
      return this.vaultAddress;
    }
    if (!this.initPromise) {
      this.initPromise = this.bootstrap(seedMarkets);
    }
    await this.initPromise;
    return this.vaultAddress!;
  }

  private async bootstrap(seedMarkets: SeedMarketCap[]): Promise<void> {
    const runtime = await LocalEvmRuntime.create();
    const deployment = await runtime.deployContract({
      contractName: "GuardedERC4626Vault",
      deployerRole: "principal",
      alias: "GuardedERC4626Vault",
      constructorArgs: [
        SANDBOX_ACCOUNTS.principal,
        SANDBOX_ACCOUNTS.curator,
        SANDBOX_ACCOUNTS.curator,
        SANDBOX_ACCOUNTS.sentinel,
        BigInt(DEFAULT_TIMELOCK_SECONDS),
        DEFAULT_MIN_LIQUIDITY_BPS,
      ],
    });

    this.runtime = runtime;
    this.vaultAddress = deployment.contractAddress;

    // Initialize seeded vault markets on-chain: submitCap -> advanceTime(86401) -> acceptCap
    if (seedMarkets.length > 0) {
      for (const m of seedMarkets) {
        const key = toMarketKey(m.marketId);
        this.trackedMarkets.set(m.marketId, key);
        const submitReceipt = await runtime.executeContract({
          contractName: "GuardedERC4626Vault",
          contractAddress: deployment.contractAddress,
          callerRole: "curator",
          functionName: "submitCap",
          args: [key, toTokenAmount(m.supplyCapUsd)],
        });
        if (submitReceipt.status !== "SUCCESS") {
          throw new Error(
            `Failed to submitCap for seed market ${m.marketId}: ${submitReceipt.decodedError ?? "unknown"}`
          );
        }
      }

      runtime.advanceTime(DEFAULT_TIMELOCK_SECONDS + 1);

      for (const m of seedMarkets) {
        const key = this.trackedMarkets.get(m.marketId)!;
        const acceptReceipt = await runtime.executeContract({
          contractName: "GuardedERC4626Vault",
          contractAddress: deployment.contractAddress,
          callerRole: "curator",
          functionName: "acceptCap",
          args: [key],
        });
        if (acceptReceipt.status !== "SUCCESS") {
          throw new Error(
            `Failed to acceptCap for seed market ${m.marketId}: ${acceptReceipt.decodedError ?? "unknown"}`
          );
        }
      }
    }
  }

  private async getReady(): Promise<{ runtime: LocalEvmRuntime; vaultAddress: AddressHex }> {
    await this.ensureInitialized();
    return {
      runtime: this.runtime!,
      vaultAddress: this.vaultAddress!,
    };
  }

  async revokeCapEmergencyOnEvm(marketId: string): Promise<EvmTxReceipt> {
    const { runtime, vaultAddress } = await this.getReady();
    const key = toMarketKey(marketId);
    this.trackedMarkets.set(marketId, key);
    return runtime.executeContract({
      contractName: "GuardedERC4626Vault",
      contractAddress: vaultAddress,
      callerRole: "sentinel",
      functionName: "revokeCapEmergency",
      args: [key],
    });
  }

  async submitCapOnEvm(marketId: string, newCapUsd: number): Promise<EvmTxReceipt> {
    const { runtime, vaultAddress } = await this.getReady();
    const key = toMarketKey(marketId);
    this.trackedMarkets.set(marketId, key);
    return runtime.executeContract({
      contractName: "GuardedERC4626Vault",
      contractAddress: vaultAddress,
      callerRole: "curator",
      functionName: "submitCap",
      args: [key, toTokenAmount(newCapUsd)],
    });
  }

  async acceptCapOnEvm(
    marketId: string,
    advanceEvmClock: boolean
  ): Promise<EvmTxReceipt> {
    const { runtime, vaultAddress } = await this.getReady();
    const key = toMarketKey(marketId);
    this.trackedMarkets.set(marketId, key);
    if (advanceEvmClock) {
      runtime.advanceTime(DEFAULT_TIMELOCK_SECONDS + 1);
    }
    return runtime.executeContract({
      contractName: "GuardedERC4626Vault",
      contractAddress: vaultAddress,
      callerRole: "curator",
      functionName: "acceptCap",
      args: [key],
    });
  }

  async anchorRiskProofOnEvm(
    proofHash: Hex,
    stressScenarioHash: Hex,
    badDebtAfterUsd: number
  ): Promise<EvmTxReceipt> {
    const { runtime, vaultAddress } = await this.getReady();
    const receipt = await runtime.executeContract({
      contractName: "GuardedERC4626Vault",
      contractAddress: vaultAddress,
      callerRole: "sentinel",
      functionName: "anchorRiskProof",
      args: [proofHash, stressScenarioHash, toTokenAmount(badDebtAfterUsd)],
    });
    if (receipt.status === "SUCCESS") {
      this.anchoredProofHashes.set(proofHash, stressScenarioHash);
    }
    return receipt;
  }

  async getMarketOnEvm(marketId: string): Promise<EvmMarketSnapshot> {
    const { runtime, vaultAddress } = await this.getReady();
    const key = toMarketKey(marketId);
    const read = await runtime.readContract({
      contractName: "GuardedERC4626Vault",
      contractAddress: vaultAddress,
      callerRole: "principal",
      functionName: "markets",
      args: [key],
    });

    const tuple = Array.isArray(read.returnData) ? read.returnData : [];
    return {
      marketId,
      marketKey: key,
      supplyCapUsd: fromTokenAmount(tuple[1]),
      allocatedUsd: fromTokenAmount(tuple[2]),
      pendingCapUsd: fromTokenAmount(tuple[3]),
      pendingCapValidAt: Number(tuple[4] ?? 0),
      active: Boolean(tuple[5]),
    };
  }

  async getAnchoredProofOnEvm(proofHash: Hex): Promise<Hex | null> {
    const { runtime, vaultAddress } = await this.getReady();
    const read = await runtime.readContract({
      contractName: "GuardedERC4626Vault",
      contractAddress: vaultAddress,
      callerRole: "principal",
      functionName: "anchoredProofs",
      args: [proofHash],
    });
    const stored = typeof read.returnData === "string" ? (read.returnData as Hex) : ZERO_BYTES32;
    if (!stored || stored === ZERO_BYTES32) {
      return null;
    }
    return stored;
  }

  async getEvmStatusSnapshot(seedMarkets: SeedMarketCap[] = []): Promise<CuratorEvmStatus> {
    await this.ensureInitialized(seedMarkets);
    const { runtime, vaultAddress } = await this.getReady();
    const base = runtime.getStatus();

    const markets: EvmMarketSnapshot[] = [];
    for (const marketId of this.trackedMarkets.keys()) {
      markets.push(await this.getMarketOnEvm(marketId));
    }

    const anchoredProofHashes: CuratorEvmStatus["anchoredProofHashes"] = [];
    for (const proofHash of this.anchoredProofHashes.keys()) {
      const stored = await this.getAnchoredProofOnEvm(proofHash);
      if (stored) {
        anchoredProofHashes.push({ proofHash, stressScenarioHash: stored });
      }
    }

    return {
      engine: base.engine,
      hardfork: base.hardfork,
      deployedAddress: vaultAddress,
      blockNumber: base.blockNumber,
      blockTimestamp: base.blockTimestamp,
      txCount: base.txCount,
      totalGasUsed: base.totalGasUsed,
      timelockSeconds: DEFAULT_TIMELOCK_SECONDS,
      minInstantLiquidityBps: DEFAULT_MIN_LIQUIDITY_BPS,
      markets,
      anchoredProofsCount: anchoredProofHashes.length,
      anchoredProofHashes,
    };
  }
}
