import {
  SANDBOX_ACCOUNTS,
  type AddressHex,
  type EvmExecutionReceipt,
  type EvmStatusSnapshot,
} from "@hackathon/web3-core";
import { LocalEvmRuntime as EmbeddedEvm } from "@hackathon/web3-core/evm";
import type { EnforcementMode, HookOnChainConfig, SentinelEvmStatus } from "../shared/types.js";

const MODE_UINT8: Record<EnforcementMode, number> = {
  SHADOW: 0,
  RATE_LIMIT: 1,
  HARD_REVERT: 2,
};

const UINT8_TO_MODE: Record<number, EnforcementMode> = {
  0: "SHADOW",
  1: "RATE_LIMIT",
  2: "HARD_REVERT",
};

function clampUint16(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(65535, Math.round(value)));
}

function toBigIntAmount(value: number): bigint {
  if (!Number.isFinite(value)) return 0n;
  return BigInt(Math.max(0, Math.round(value)));
}

export interface HookConfigInput {
  maxBlockOutflowBps: number;
  maxOracleDeviationBps: number;
  minCollateralRatioBps: number;
  enforcementMode: EnforcementMode | number;
}

export class SentinelEvmBridge {
  private initPromise: Promise<{
    runtime: EmbeddedEvm;
    hookAddress: AddressHex;
    policyGuardAddress: AddressHex;
  }> | null = null;

  private async ensureInitialized(): Promise<{
    runtime: EmbeddedEvm;
    hookAddress: AddressHex;
    policyGuardAddress: AddressHex;
  }> {
    if (!this.initPromise) {
      this.initPromise = (async () => {
        const runtime = await EmbeddedEvm.create();
        const hookDeploy = await runtime.deployContract({
          contractName: "InvariantCircuitBreakerHook",
          deployerRole: "guardian",
          constructorArgs: [SANDBOX_ACCOUNTS.guardian],
        });
        const guardDeploy = await runtime.deployContract({
          contractName: "ERC7579PolicyGuard",
          deployerRole: "guardian",
        });
        return {
          runtime,
          hookAddress: hookDeploy.contractAddress,
          policyGuardAddress: guardDeploy.contractAddress,
        };
      })().catch((err) => {
        this.initPromise = null;
        throw err;
      });
    }
    return this.initPromise;
  }

  async getDeployedAddresses(): Promise<{
    hookAddress: AddressHex;
    policyGuardAddress: AddressHex;
  }> {
    const { hookAddress, policyGuardAddress } = await this.ensureInitialized();
    return { hookAddress, policyGuardAddress };
  }

  async syncHookConfigOnEvm(config: HookConfigInput): Promise<EvmExecutionReceipt> {
    const { runtime, hookAddress } = await this.ensureInitialized();
    const modeNum =
      typeof config.enforcementMode === "number"
        ? config.enforcementMode
        : MODE_UINT8[config.enforcementMode];

    return runtime.executeContract({
      contractName: "InvariantCircuitBreakerHook",
      contractAddress: hookAddress,
      callerRole: "guardian",
      functionName: "configureInvariants",
      args: [
        clampUint16(config.maxBlockOutflowBps),
        clampUint16(config.maxOracleDeviationBps),
        clampUint16(config.minCollateralRatioBps),
        Math.max(0, Math.min(2, Math.round(modeNum))),
      ],
      staticCall: false,
    });
  }

  async registerRuleOnEvm(
    ruleId: `0x${string}`,
    expression: string,
    threshold: number | bigint
  ): Promise<EvmExecutionReceipt> {
    const { runtime, hookAddress } = await this.ensureInitialized();
    const thresholdBig = typeof threshold === "bigint" ? threshold : toBigIntAmount(threshold);

    return runtime.executeContract({
      contractName: "InvariantCircuitBreakerHook",
      contractAddress: hookAddress,
      callerRole: "guardian",
      functionName: "registerInvariantRule",
      args: [ruleId, expression, thresholdBig],
      staticCall: false,
    });
  }

  async checkAndGuardOnEvm(
    tvlUsd: number,
    outflowUsd: number,
    oracleDeviationBps: number,
    postCollateralRatioBps: number
  ): Promise<EvmExecutionReceipt> {
    const { runtime, hookAddress } = await this.ensureInitialized();
    // MUST use staticCall: false because InvariantCircuitBreakerHook.checkAndGuard
    // emits GuardWarning in SHADOW and RATE_LIMIT modes (STATICCALL forbids LOG opcodes).
    return runtime.executeContract({
      contractName: "InvariantCircuitBreakerHook",
      contractAddress: hookAddress,
      callerRole: "principal",
      functionName: "checkAndGuard",
      args: [
        toBigIntAmount(tvlUsd),
        toBigIntAmount(outflowUsd),
        clampUint16(oracleDeviationBps),
        clampUint16(postCollateralRatioBps),
      ],
      staticCall: false,
    });
  }

  async emergencyPauseOnEvm(incidentHash: `0x${string}`): Promise<EvmExecutionReceipt> {
    const { runtime, hookAddress } = await this.ensureInitialized();
    return runtime.executeContract({
      contractName: "InvariantCircuitBreakerHook",
      contractAddress: hookAddress,
      callerRole: "guardian",
      functionName: "emergencyPause",
      args: [incidentHash],
      staticCall: false,
    });
  }

  async unpauseOnEvm(): Promise<EvmExecutionReceipt> {
    const { runtime, hookAddress } = await this.ensureInitialized();
    return runtime.executeContract({
      contractName: "InvariantCircuitBreakerHook",
      contractAddress: hookAddress,
      callerRole: "guardian",
      functionName: "unpause",
      args: [],
      staticCall: false,
    });
  }

  async readHookConfig(): Promise<HookOnChainConfig> {
    const { runtime, hookAddress } = await this.ensureInitialized();
    const receipt = await runtime.readContract({
      contractName: "InvariantCircuitBreakerHook",
      contractAddress: hookAddress,
      callerRole: "guardian",
      functionName: "config",
      args: [],
    });

    const raw = receipt.returnData;
    let maxBlockOutflowBps = 500;
    let maxOracleDeviationBps = 150;
    let minCollateralRatioBps = 11500;
    let enforcementMode = 0;
    let paused = false;

    if (Array.isArray(raw)) {
      maxBlockOutflowBps = Number(raw[0] ?? 500);
      maxOracleDeviationBps = Number(raw[1] ?? 150);
      minCollateralRatioBps = Number(raw[2] ?? 11500);
      enforcementMode = Number(raw[3] ?? 0);
      paused = Boolean(raw[4]);
    } else if (raw && typeof raw === "object") {
      const obj = raw as Record<string, unknown>;
      maxBlockOutflowBps = Number(obj.maxBlockOutflowBps ?? obj[0] ?? 500);
      maxOracleDeviationBps = Number(obj.maxOracleDeviationBps ?? obj[1] ?? 150);
      minCollateralRatioBps = Number(obj.minCollateralRatioBps ?? obj[2] ?? 11500);
      enforcementMode = Number(obj.enforcementMode ?? obj[3] ?? 0);
      paused = Boolean(obj.paused ?? obj[4]);
    }

    return {
      maxBlockOutflowBps,
      maxOracleDeviationBps,
      minCollateralRatioBps,
      enforcementMode,
      enforcementModeLabel: UINT8_TO_MODE[enforcementMode] ?? "SHADOW",
      paused,
    };
  }

  async getEvmStatusSnapshot(): Promise<SentinelEvmStatus> {
    const { runtime, hookAddress, policyGuardAddress } = await this.ensureInitialized();
    const status: EvmStatusSnapshot = runtime.getStatus();
    const config = await this.readHookConfig();

    return {
      ...status,
      guardianAddress: SANDBOX_ACCOUNTS.guardian,
      hookAddress,
      policyGuardAddress,
      config,
    };
  }
}

export const defaultEvmBridge = new SentinelEvmBridge();

export function syncHookConfigOnEvm(config: HookConfigInput): Promise<EvmExecutionReceipt> {
  return defaultEvmBridge.syncHookConfigOnEvm(config);
}

export function registerRuleOnEvm(
  ruleId: `0x${string}`,
  expression: string,
  threshold: number | bigint
): Promise<EvmExecutionReceipt> {
  return defaultEvmBridge.registerRuleOnEvm(ruleId, expression, threshold);
}

export function checkAndGuardOnEvm(
  tvlUsd: number,
  outflowUsd: number,
  oracleDeviationBps: number,
  postCollateralRatioBps: number
): Promise<EvmExecutionReceipt> {
  return defaultEvmBridge.checkAndGuardOnEvm(
    tvlUsd,
    outflowUsd,
    oracleDeviationBps,
    postCollateralRatioBps
  );
}

export function emergencyPauseOnEvm(incidentHash: `0x${string}`): Promise<EvmExecutionReceipt> {
  return defaultEvmBridge.emergencyPauseOnEvm(incidentHash);
}

export function getEvmStatusSnapshot(): Promise<SentinelEvmStatus> {
  return defaultEvmBridge.getEvmStatusSnapshot();
}

export function modeToUint8(mode: EnforcementMode): number {
  return MODE_UINT8[mode];
}
