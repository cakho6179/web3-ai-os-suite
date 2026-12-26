import { createPublicClient, formatGwei, http } from "viem";
import type {
  AddressHex,
  BytecodeInspectionReport,
  LiveRpcSnapshot,
} from "./types.js";

const DEFAULT_RPC_URL = "https://sepolia.base.org";

function scanOpcodes(bytecodeHex: string): BytecodeInspectionReport["opcodesDetected"] {
  const hex = bytecodeHex.toLowerCase().replace(/^0x/, "");
  const bytes: number[] = [];
  for (let i = 0; i + 1 < hex.length; i += 2) {
    const byte = Number.parseInt(hex.slice(i, i + 2), 16);
    if (!Number.isNaN(byte)) bytes.push(byte);
  }

  let delegatecall = false;
  let selfdestruct = false;
  let origin = false;
  let create2 = false;

  // Walk bytecode skipping PUSH1..PUSH32 immediate bytes to avoid false positives.
  for (let i = 0; i < bytes.length; i++) {
    const op = bytes[i];
    if (op === undefined) continue;
    if (op >= 0x60 && op <= 0x7f) {
      i += op - 0x5f;
      continue;
    }
    if (op === 0xf4) delegatecall = true;
    if (op === 0xff) selfdestruct = true;
    if (op === 0x32) origin = true;
    if (op === 0xf5) create2 = true;
  }

  return { delegatecall, selfdestruct, origin, create2 };
}

export async function fetchLiveNetworkSnapshot(
  rpcUrl?: string
): Promise<LiveRpcSnapshot> {
  const resolvedUrl = rpcUrl?.trim() || process.env.RPC_URL?.trim() || DEFAULT_RPC_URL;
  const checkedAt = new Date().toISOString();

  try {
    const client = createPublicClient({
      transport: http(resolvedUrl, { timeout: 3500, retryCount: 0 }),
    });
    const [chainId, blockNumber, gasPrice] = await Promise.all([
      client.getChainId(),
      client.getBlockNumber(),
      client.getGasPrice(),
    ]);
    return {
      connected: true,
      mode: "live-rpc",
      rpcUrl: resolvedUrl,
      chainId,
      blockNumber: blockNumber.toString(),
      gasPriceGwei: Number(formatGwei(gasPrice)).toFixed(4),
      checkedAt,
    };
  } catch (err) {
    return {
      connected: false,
      mode: "embedded-evm-local",
      rpcUrl: resolvedUrl,
      checkedAt,
      error: err instanceof Error ? err.message : "RPC unreachable",
    };
  }
}

export async function inspectLiveContractAddress(
  address: AddressHex,
  rpcUrl?: string
): Promise<BytecodeInspectionReport> {
  const resolvedUrl = rpcUrl?.trim() || process.env.RPC_URL?.trim() || DEFAULT_RPC_URL;

  try {
    const client = createPublicClient({
      transport: http(resolvedUrl, { timeout: 3500, retryCount: 0 }),
    });
    const code = await client.getBytecode({ address });
    if (!code || code === "0x") {
      return {
        address,
        rpcUrl: resolvedUrl,
        connected: true,
        bytecodeSizeBytes: 0,
        hasCode: false,
        isEip1967ProxyHint: false,
        opcodesDetected: {
          delegatecall: false,
          selfdestruct: false,
          origin: false,
          create2: false,
        },
        riskFlags: ["Address has no runtime bytecode (EOA or undeployed on selected chain)."],
      };
    }

    const opcodesDetected = scanOpcodes(code);
    const eip1967Slot =
      "360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
    const isEip1967ProxyHint = code.toLowerCase().includes(eip1967Slot);
    const riskFlags: string[] = [];

    if (opcodesDetected.selfdestruct) {
      riskFlags.push("Contains SELFDESTRUCT (0xFF) opcode — verify deprecation/access control.");
    }
    if (opcodesDetected.origin) {
      riskFlags.push("Contains ORIGIN (0x32 / tx.origin) — susceptible to phishing authorization.");
    }
    if (opcodesDetected.delegatecall) {
      riskFlags.push("Contains DELEGATECALL (0xF4) — inspect implementation mutability & storage layout.");
    }
    if (isEip1967ProxyHint) {
      riskFlags.push("Matches EIP-1967 implementation storage slot (upgradeable proxy).");
    }

    return {
      address,
      rpcUrl: resolvedUrl,
      connected: true,
      bytecodeSizeBytes: (code.length - 2) / 2,
      hasCode: true,
      isEip1967ProxyHint,
      opcodesDetected,
      riskFlags,
    };
  } catch (err) {
    return {
      address,
      rpcUrl: resolvedUrl,
      connected: false,
      bytecodeSizeBytes: 0,
      hasCode: false,
      isEip1967ProxyHint: false,
      opcodesDetected: {
        delegatecall: false,
        selfdestruct: false,
        origin: false,
        create2: false,
      },
      riskFlags: [],
      error: err instanceof Error ? err.message : "Live RPC bytecode inspection failed",
    };
  }
}
