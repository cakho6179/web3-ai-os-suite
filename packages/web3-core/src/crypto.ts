import {
  encodeFunctionData,
  keccak256,
  toHex,
  verifyTypedData,
  type Abi,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { AddressHex, Eip712SignatureEnvelope } from "./types.js";

/**
 * Deterministic sandbox accounts for local demos and unit tests.
 * SANDBOX_ONLY — NEVER use these keys on mainnet or with real funds.
 */
export const SANDBOX_PRIVATE_KEYS = {
  principal: "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  curator: "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  sentinel: "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  verifier: "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
  guardian: "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a",
  agentAlpha: "0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba",
  agentBeta: "0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e",
  agentGamma: "0x4bbbf85ce3377467afe5d46f804f221813b2bb87f24d81f6091fcdbf7f435021",
} as const satisfies Record<string, Hex>;

export type SandboxRole = keyof typeof SANDBOX_PRIVATE_KEYS;

export const SANDBOX_ACCOUNTS: Record<SandboxRole, AddressHex> = {
  principal: privateKeyToAccount(SANDBOX_PRIVATE_KEYS.principal).address,
  curator: privateKeyToAccount(SANDBOX_PRIVATE_KEYS.curator).address,
  sentinel: privateKeyToAccount(SANDBOX_PRIVATE_KEYS.sentinel).address,
  verifier: privateKeyToAccount(SANDBOX_PRIVATE_KEYS.verifier).address,
  guardian: privateKeyToAccount(SANDBOX_PRIVATE_KEYS.guardian).address,
  agentAlpha: privateKeyToAccount(SANDBOX_PRIVATE_KEYS.agentAlpha).address,
  agentBeta: privateKeyToAccount(SANDBOX_PRIVATE_KEYS.agentBeta).address,
  agentGamma: privateKeyToAccount(SANDBOX_PRIVATE_KEYS.agentGamma).address,
};

function canonicalize(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : String(value);
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  if (typeof value !== "object") return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(canonicalize);

  const sorted: Record<string, unknown> = {};
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record).sort()) {
    const val = record[key];
    if (val !== undefined) {
      sorted[key] = canonicalize(val);
    }
  }
  return sorted;
}

export function hashCanonicalPayload(payload: unknown): Hex {
  const serialized = JSON.stringify(canonicalize(payload));
  return keccak256(toHex(serialized));
}

export interface SignEip712Input {
  accountKey: SandboxRole;
  domainName: string;
  domainVersion?: string;
  chainId?: number;
  primaryType: string;
  types: Record<string, Array<{ name: string; type: string }>>;
  message: Record<string, string | number | boolean>;
}

export async function signEip712Artifact(
  input: SignEip712Input
): Promise<Eip712SignatureEnvelope> {
  const account = privateKeyToAccount(SANDBOX_PRIVATE_KEYS[input.accountKey]);
  const domainVersion = input.domainVersion ?? "1";
  const chainId = input.chainId ?? 84532; // Base Sepolia default

  const domain = {
    name: input.domainName,
    version: domainVersion,
    chainId,
  };

  const signature = await account.signTypedData({
    domain,
    types: input.types,
    primaryType: input.primaryType,
    message: input.message,
  });

  return {
    domainName: input.domainName,
    domainVersion,
    chainId,
    primaryType: input.primaryType,
    signer: account.address,
    signerRole: input.accountKey,
    payloadHash: hashCanonicalPayload(input.message),
    signature,
    signedAt: new Date().toISOString(),
    types: input.types,
    message: input.message,
  };
}

export async function verifyEip712Artifact(
  envelope: Eip712SignatureEnvelope
): Promise<boolean> {
  try {
    return await verifyTypedData({
      address: envelope.signer,
      domain: {
        name: envelope.domainName,
        version: envelope.domainVersion,
        chainId: envelope.chainId,
      },
      types: envelope.types,
      primaryType: envelope.primaryType,
      message: envelope.message,
      signature: envelope.signature,
    });
  } catch {
    return false;
  }
}

export function encodeAbiCall(input: {
  abi: Abi;
  functionName: string;
  args: readonly unknown[];
}): { calldata: Hex; selector: Hex } {
  const calldata = encodeFunctionData({
    abi: input.abi,
    functionName: input.functionName,
    args: input.args,
  });
  const selector = calldata.slice(0, 10) as Hex;
  return { calldata, selector };
}

export function shortAddress(address: string): string {
  if (address.length < 12) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function shortHash(hash: string): string {
  if (hash.length < 14) return hash;
  return `${hash.slice(0, 10)}...${hash.slice(-6)}`;
}
