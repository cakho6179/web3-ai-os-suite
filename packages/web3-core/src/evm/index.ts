import { Common, Hardfork, Mainnet } from "@ethereumjs/common";
import {
  bytesToHex,
  createAccount,
  createAddressFromString,
  hexToBytes,
} from "@ethereumjs/util";
import { createVM, type VM } from "@ethereumjs/vm";
import {
  decodeErrorResult,
  decodeEventLog,
  decodeFunctionResult,
  encodeDeployData,
  getAddress,
  keccak256,
  toHex,
  type Abi,
  type Hex,
} from "viem";
import { compileContractByName, type ContractName } from "../contracts/index.js";
import { encodeAbiCall, SANDBOX_ACCOUNTS, type SandboxRole } from "../crypto.js";
import type {
  AddressHex,
  EvmDecodedEvent,
  EvmDeploymentReceipt,
  EvmExecutionReceipt,
  EvmStatusSnapshot,
} from "../types.js";

function toJsonSafe(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(toJsonSafe);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = toJsonSafe(v);
    }
    return out;
  }
  return value;
}

function makeFakeTxHash(seed: Record<string, unknown>): Hex {
  return keccak256(toHex(JSON.stringify(seed)));
}

export class LocalEvmRuntime {
  private readonly vm: VM;
  private readonly common: Common;
  private blockNumber = 21_500_000;
  private blockTimestamp: number;
  private txCount = 0;
  private totalGasUsed = 0n;
  private readonly deployed = new Map<string, { contractName: ContractName; address: AddressHex }>();

  private constructor(vm: VM, common: Common, initialTimestamp: number) {
    this.vm = vm;
    this.common = common;
    this.blockTimestamp = initialTimestamp;
  }

  static async create(options?: { initialTimestamp?: number }): Promise<LocalEvmRuntime> {
    const common = new Common({ chain: Mainnet, hardfork: Hardfork.Cancun });
    const vm = await createVM({ common });
    const initialTimestamp = options?.initialTimestamp ?? Math.floor(Date.now() / 1000);
    const runtime = new LocalEvmRuntime(vm, common, initialTimestamp);

    // Pre-fund all sandbox role accounts with 100 ETH each.
    for (const addr of Object.values(SANDBOX_ACCOUNTS)) {
      await vm.stateManager.putAccount(
        createAddressFromString(addr),
        createAccount({ nonce: 0n, balance: 100n * 10n ** 18n })
      );
    }

    return runtime;
  }

  private buildBlockContext() {
    const num = BigInt(this.blockNumber);
    const ts = BigInt(this.blockTimestamp);
    const zeroBytes = new Uint8Array(32);
    const coinbase = createAddressFromString("0x0000000000000000000000000000000000000001");
    return {
      header: {
        number: num,
        timestamp: ts,
        gasLimit: 30_000_000n,
        baseFeePerGas: 1_000_000_000n,
        difficulty: 0n,
        prevRandao: zeroBytes,
        coinbase,
        common: this.common,
        getBlobGasPrice: () => 1n,
        calcNextBaseFee: () => 1_000_000_000n,
      },
    };
  }

  advanceTime(seconds: number): number {
    if (!Number.isFinite(seconds) || seconds < 0) {
      throw new Error("seconds must be a non-negative finite number");
    }
    this.blockTimestamp += Math.floor(seconds);
    this.blockNumber += 1;
    return this.blockTimestamp;
  }

  getBlockTimestamp(): number {
    return this.blockTimestamp;
  }

  getBlockNumber(): number {
    return this.blockNumber;
  }

  async deployContract(input: {
    contractName: ContractName;
    deployerRole?: SandboxRole;
    constructorArgs?: readonly unknown[];
    alias?: string;
  }): Promise<EvmDeploymentReceipt> {
    const artifact = compileContractByName(input.contractName);
    if (artifact.errors.length > 0) {
      throw new Error(`Contract ${input.contractName} compile errors: ${artifact.errors.join("; ")}`);
    }

    const deployer = SANDBOX_ACCOUNTS[input.deployerRole ?? "principal"];
    const callerAddr = createAddressFromString(deployer);
    const abi = artifact.abi as Abi;

    const deployData = encodeDeployData({
      abi,
      bytecode: artifact.bytecode as Hex,
      args: input.constructorArgs ?? [],
    });

    const result = await this.vm.evm.runCall({
      caller: callerAddr,
      origin: callerAddr,
      data: hexToBytes(deployData),
      gasLimit: 8_000_000n,
      block: this.buildBlockContext() as never,
    });

    if (result.execResult.exceptionError || !result.createdAddress) {
      const reason = result.execResult.exceptionError?.error ?? "missing createdAddress";
      throw new Error(`Deploy ${input.contractName} reverted: ${reason}`);
    }

    const contractAddress = getAddress(bytesToHex(result.createdAddress.bytes)) as AddressHex;
    const gasUsed = result.execResult.executionGasUsed;
    this.totalGasUsed += gasUsed;
    this.txCount += 1;
    this.blockNumber += 1;

    const key = input.alias ?? input.contractName;
    this.deployed.set(key, { contractName: input.contractName, address: contractAddress });

    return {
      contractName: input.contractName,
      contractAddress,
      deployer,
      txHash: makeFakeTxHash({
        kind: "deploy",
        contractName: input.contractName,
        contractAddress,
        blockNumber: this.blockNumber,
        txCount: this.txCount,
      }),
      blockNumber: this.blockNumber,
      blockTimestamp: this.blockTimestamp,
      gasUsed: gasUsed.toString(),
      bytecodeSizeBytes: artifact.bytecodeSizeBytes,
    };
  }

  getDeployedAddress(nameOrAlias: string): AddressHex | undefined {
    return this.deployed.get(nameOrAlias)?.address;
  }

  async executeContract(input: {
    contractName: ContractName;
    contractAddress: AddressHex;
    callerRole?: SandboxRole;
    callerAddress?: AddressHex;
    functionName: string;
    args?: readonly unknown[];
    staticCall?: boolean;
  }): Promise<EvmExecutionReceipt> {
    const artifact = compileContractByName(input.contractName);
    const abi = artifact.abi as Abi;
    const caller = input.callerAddress ?? SANDBOX_ACCOUNTS[input.callerRole ?? "principal"];
    const callerAddr = createAddressFromString(caller);
    const targetAddr = createAddressFromString(input.contractAddress);

    const { calldata, selector } = encodeAbiCall({
      abi,
      functionName: input.functionName,
      args: input.args ?? [],
    });

    const isStatic = Boolean(input.staticCall);
    const result = await this.vm.evm.runCall({
      to: targetAddr,
      caller: callerAddr,
      origin: callerAddr,
      data: hexToBytes(calldata),
      gasLimit: 5_000_000n,
      isStatic,
      block: this.buildBlockContext() as never,
    });

    const gasUsed = result.execResult.executionGasUsed;
    const returnHex = bytesToHex(result.execResult.returnValue) as Hex;

    if (!isStatic) {
      this.totalGasUsed += gasUsed;
      this.txCount += 1;
      this.blockNumber += 1;
    }

    const txHash = makeFakeTxHash({
      contractAddress: input.contractAddress,
      functionName: input.functionName,
      selector,
      caller,
      blockNumber: this.blockNumber,
      txCount: this.txCount,
      staticCall: isStatic,
    });

    if (result.execResult.exceptionError) {
      let decodedError: string = String(result.execResult.exceptionError.error);
      let decodedErrorArgs: string[] | undefined;
      if (returnHex && returnHex !== "0x") {
        try {
          const decoded = decodeErrorResult({ abi, data: returnHex });
          decodedError = decoded.errorName;
          if (decoded.args && decoded.args.length > 0) {
            decodedErrorArgs = decoded.args.map((a) => String(toJsonSafe(a)));
          }
        } catch {
          // Keep raw EVM exception string when revert payload is untyped
        }
      }

      return {
        status: "REVERTED",
        contractName: input.contractName,
        contractAddress: input.contractAddress,
        caller,
        functionName: input.functionName,
        selector,
        calldata,
        txHash,
        blockNumber: this.blockNumber,
        blockTimestamp: this.blockTimestamp,
        gasUsed: gasUsed.toString(),
        staticCall: isStatic,
        decodedError,
        decodedErrorArgs,
        events: [],
      };
    }

    let returnData: unknown = undefined;
    if (returnHex && returnHex !== "0x") {
      try {
        returnData = toJsonSafe(
          decodeFunctionResult({
            abi,
            functionName: input.functionName,
            data: returnHex,
          })
        );
      } catch {
        returnData = returnHex;
      }
    }

    const events: EvmDecodedEvent[] = [];
    for (const log of result.execResult.logs ?? []) {
      const [addrBytes, topicsBytes, dataBytes] = log;
      const logAddress = getAddress(bytesToHex(addrBytes)) as AddressHex;
      const topics = topicsBytes.map((t) => bytesToHex(t) as Hex) as [Hex, ...Hex[]];
      const data = bytesToHex(dataBytes) as Hex;
      try {
        const decodedLog = decodeEventLog({
          abi,
          data,
          topics,
        });
        const args: Record<string, string> = {};
        if (decodedLog.args && typeof decodedLog.args === "object") {
          for (const [k, v] of Object.entries(decodedLog.args as unknown as Record<string, unknown>)) {
            args[k] = String(toJsonSafe(v));
          }
        }
        events.push({
          eventName: String(decodedLog.eventName ?? "Event"),
          args,
          address: logAddress,
        });
      } catch {
        // Ignore unrecognized logs
      }
    }

    return {
      status: "SUCCESS",
      contractName: input.contractName,
      contractAddress: input.contractAddress,
      caller,
      functionName: input.functionName,
      selector,
      calldata,
      txHash,
      blockNumber: this.blockNumber,
      blockTimestamp: this.blockTimestamp,
      gasUsed: gasUsed.toString(),
      staticCall: isStatic,
      returnData,
      events,
    };
  }

  async readContract(input: {
    contractName: ContractName;
    contractAddress: AddressHex;
    callerRole?: SandboxRole;
    functionName: string;
    args?: readonly unknown[];
  }): Promise<EvmExecutionReceipt> {
    return this.executeContract({ ...input, staticCall: true });
  }

  getStatus(): EvmStatusSnapshot {
    const deployedContracts: Record<string, AddressHex> = {};
    for (const [key, entry] of this.deployed.entries()) {
      deployedContracts[key] = entry.address;
    }
    return {
      engine: "@ethereumjs/vm",
      hardfork: "cancun",
      blockNumber: this.blockNumber,
      blockTimestamp: this.blockTimestamp,
      txCount: this.txCount,
      totalGasUsed: this.totalGasUsed.toString(),
      deployedContracts,
    };
  }
}
