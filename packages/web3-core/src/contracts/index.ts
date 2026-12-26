import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { toFunctionSelector, type AbiFunction } from "viem";
import type { CompiledContractArtifact } from "../types.js";

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const CONTRACTS_DIR = resolve(__dirname, "../../contracts");

export const CONTRACT_NAMES = [
  "ERC7579PolicyGuard",
  "X402ConditionalEscrow",
  "ERC8004AgentRegistry",
  "InvariantCircuitBreakerHook",
  "GuardedERC4626Vault",
] as const;

export type ContractName = (typeof CONTRACT_NAMES)[number];

interface SolcError {
  severity: "error" | "warning";
  formattedMessage: string;
}

interface SolcOutput {
  errors?: SolcError[];
  contracts?: Record<
    string,
    Record<
      string,
      {
        abi?: unknown[];
        evm?: {
          bytecode?: {
            object?: string;
          };
        };
      }
    >
  >;
}

interface SolcModule {
  version: () => string;
  compile: (input: string) => string;
}

const artifactCache = new Map<ContractName, CompiledContractArtifact>();

function extractSelectors(abi: unknown[]): Record<string, string> {
  const selectors: Record<string, string> = {};
  for (const item of abi) {
    if (
      item &&
      typeof item === "object" &&
      (item as { type?: string }).type === "function" &&
      typeof (item as { name?: string }).name === "string"
    ) {
      const fn = item as AbiFunction;
      const inputsSig = (fn.inputs ?? []).map((i) => i.type).join(",");
      const signature = `${fn.name}(${inputsSig})`;
      try {
        selectors[signature] = toFunctionSelector(fn);
      } catch {
        // Skip complex tuple selectors if formatting differs
      }
    }
  }
  return selectors;
}

export function compileContractByName(name: ContractName): CompiledContractArtifact {
  const cached = artifactCache.get(name);
  if (cached) return cached;

  const solc = require("solc") as SolcModule;
  const filename = `${name}.sol`;
  const source = readFileSync(resolve(CONTRACTS_DIR, filename), "utf8");

  const input = {
    language: "Solidity",
    sources: {
      [filename]: { content: source },
    },
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: "paris",
      outputSelection: {
        "*": {
          "*": ["abi", "evm.bytecode.object"],
        },
      },
    },
  };

  const rawOutput = JSON.parse(solc.compile(JSON.stringify(input))) as SolcOutput;
  const errors = (rawOutput.errors ?? [])
    .filter((e) => e.severity === "error")
    .map((e) => e.formattedMessage);
  const warnings = (rawOutput.errors ?? [])
    .filter((e) => e.severity === "warning")
    .map((e) => e.formattedMessage);

  const contractObj = rawOutput.contracts?.[filename]?.[name];
  const abi = contractObj?.abi ?? [];
  const rawBytecode = contractObj?.evm?.bytecode?.object ?? "";
  const bytecode = rawBytecode ? `0x${rawBytecode}` : "0x";

  const artifact: CompiledContractArtifact = {
    name,
    filename,
    compilerVersion: solc.version(),
    source,
    abi,
    bytecode,
    bytecodeSizeBytes: rawBytecode ? rawBytecode.length / 2 : 0,
    selectors: extractSelectors(abi),
    warnings,
    errors,
  };

  artifactCache.set(name, artifact);
  return artifact;
}

export function compileAllContracts(): CompiledContractArtifact[] {
  return CONTRACT_NAMES.map((name) => compileContractByName(name));
}

export function compileCustomSolidity(
  contractName: string,
  source: string
): CompiledContractArtifact {
  const solc = require("solc") as SolcModule;
  const safeName = contractName.replace(/[^A-Za-z0-9_]/g, "") || "CustomContract";
  const filename = `${safeName}.sol`;

  const input = {
    language: "Solidity",
    sources: {
      [filename]: { content: source },
    },
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: "paris",
      outputSelection: {
        "*": {
          "*": ["abi", "evm.bytecode.object"],
        },
      },
    },
  };

  const rawOutput = JSON.parse(solc.compile(JSON.stringify(input))) as SolcOutput;
  const errors = (rawOutput.errors ?? [])
    .filter((e) => e.severity === "error")
    .map((e) => e.formattedMessage);
  const warnings = (rawOutput.errors ?? [])
    .filter((e) => e.severity === "warning")
    .map((e) => e.formattedMessage);

  const fileContracts = rawOutput.contracts?.[filename] ?? {};
  const resolvedName =
    fileContracts[safeName] ? safeName : Object.keys(fileContracts)[0] ?? safeName;
  const contractObj = fileContracts[resolvedName];
  const abi = contractObj?.abi ?? [];
  const rawBytecode = contractObj?.evm?.bytecode?.object ?? "";
  const bytecode = rawBytecode ? `0x${rawBytecode}` : "0x";

  return {
    name: resolvedName,
    filename,
    compilerVersion: solc.version(),
    source,
    abi,
    bytecode,
    bytecodeSizeBytes: rawBytecode ? rawBytecode.length / 2 : 0,
    selectors: extractSelectors(abi),
    warnings,
    errors,
  };
}

