import type { Hex } from "viem";
import type { AddressHex, Eip712SignatureEnvelope } from "./types.js";

interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
}

function getInjectedProvider(): Eip1193Provider | null {
  if (typeof globalThis === "undefined") return null;
  const eth = (globalThis as { ethereum?: Eip1193Provider }).ethereum;
  return eth && typeof eth.request === "function" ? eth : null;
}

export function hasInjectedWallet(): boolean {
  return getInjectedProvider() !== null;
}

export interface ConnectedWallet {
  address: AddressHex;
  chainId: number;
}

export async function connectInjectedWallet(): Promise<ConnectedWallet> {
  const provider = getInjectedProvider();
  if (!provider) {
    throw new Error("No EIP-1193 wallet detected (install MetaMask, Rabby, or Coinbase Wallet).");
  }
  const accounts = (await provider.request({
    method: "eth_requestAccounts",
  })) as string[];
  const address = accounts[0] as AddressHex | undefined;
  if (!address) {
    throw new Error("Wallet returned no active accounts.");
  }
  const chainIdHex = (await provider.request({
    method: "eth_chainId",
  })) as string;
  return {
    address,
    chainId: Number.parseInt(chainIdHex, 16) || 1,
  };
}

export async function switchToBaseSepolia(): Promise<void> {
  const provider = getInjectedProvider();
  if (!provider) {
    throw new Error("No EIP-1193 wallet detected.");
  }
  const chainIdHex = "0x14a34"; // 84532 Base Sepolia
  try {
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: chainIdHex }],
    });
  } catch {
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: chainIdHex,
          chainName: "Base Sepolia",
          nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
          rpcUrls: ["https://sepolia.base.org"],
          blockExplorerUrls: ["https://sepolia.basescan.org"],
        },
      ],
    });
  }
}

export async function signTypedDataWithWallet(
  account: AddressHex,
  envelope: Pick<
    Eip712SignatureEnvelope,
    "domainName" | "domainVersion" | "chainId" | "primaryType" | "types" | "message"
  >
): Promise<Hex> {
  const provider = getInjectedProvider();
  if (!provider) {
    throw new Error("No EIP-1193 wallet detected.");
  }

  const typedData = {
    domain: {
      name: envelope.domainName,
      version: envelope.domainVersion,
      chainId: envelope.chainId,
    },
    types: {
      EIP712Domain: [
        { name: "name", type: "string" },
        { name: "version", type: "string" },
        { name: "chainId", type: "uint256" },
      ],
      ...envelope.types,
    },
    primaryType: envelope.primaryType,
    message: envelope.message,
  };

  return (await provider.request({
    method: "eth_signTypedData_v4",
    params: [account, JSON.stringify(typedData)],
  })) as Hex;
}
