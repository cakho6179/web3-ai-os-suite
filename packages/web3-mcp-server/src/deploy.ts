import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createPublicClient, createWalletClient, http, type Abi, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { SANDBOX_ACCOUNTS } from "@hackathon/web3-core";
import { CONTRACT_NAMES, compileContractByName, type ContractName } from "@hackathon/web3-core/contracts";
import { LocalEvmRuntime } from "@hackathon/web3-core/evm";

function constructorArgsFor(name: ContractName): readonly unknown[] {
  if (name === "InvariantCircuitBreakerHook") {
    return [SANDBOX_ACCOUNTS.guardian];
  }
  if (name === "GuardedERC4626Vault") {
    return [
      SANDBOX_ACCOUNTS.principal,
      SANDBOX_ACCOUNTS.curator,
      SANDBOX_ACCOUNTS.curator,
      SANDBOX_ACCOUNTS.sentinel,
      86400n,
      1500,
    ];
  }
  return [];
}

async function main() {
  const dryRun =
    process.argv.includes("--dry-run") ||
    !process.env.RPC_URL ||
    !process.env.DEPLOYER_PRIVATE_KEY;
  const outDir = resolve(process.cwd(), "../../deployments");
  mkdirSync(outDir, { recursive: true });

  if (dryRun) {
    const evm = await LocalEvmRuntime.create();
    const records: Record<string, unknown> = {};
    for (const name of CONTRACT_NAMES) {
      const receipt = await evm.deployContract({
        contractName: name,
        deployerRole: "principal",
        constructorArgs: constructorArgsFor(name),
      });
      records[name] = receipt;
      console.log(
        `[DRY-RUN DEPLOYED] ${name} -> ${receipt.contractAddress} (${receipt.bytecodeSizeBytes} B, gas=${receipt.gasUsed})`
      );
    }
    const outPath = resolve(outDir, "local-evm.json");
    writeFileSync(
      outPath,
      JSON.stringify(
        {
          mode: "embedded-ethereumjs-cancun-evm",
          deployedAt: new Date().toISOString(),
          contracts: records,
        },
        null,
        2
      )
    );
    console.log(`Saved manifest: ${outPath}`);
    return;
  }

  const rpcUrl = process.env.RPC_URL!.trim();
  const privateKey = process.env.DEPLOYER_PRIVATE_KEY!.trim() as Hex;
  const account = privateKeyToAccount(privateKey);
  const publicClient = createPublicClient({ transport: http(rpcUrl) });
  const chainId = await publicClient.getChainId();
  const walletClient = createWalletClient({ account, transport: http(rpcUrl) });

  const records: Record<string, unknown> = {};
  for (const name of CONTRACT_NAMES) {
    const artifact = compileContractByName(name);
    if (artifact.errors.length > 0) {
      throw new Error(`Compile error in ${name}: ${artifact.errors.join("; ")}`);
    }
    const hash = await walletClient.deployContract({
      chain: null,
      abi: artifact.abi as Abi,
      bytecode: artifact.bytecode as Hex,
      args: constructorArgsFor(name),
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    records[name] = {
      contractName: name,
      contractAddress: receipt.contractAddress,
      txHash: hash,
      blockNumber: receipt.blockNumber.toString(),
      gasUsed: receipt.gasUsed.toString(),
    };
    console.log(`[TESTNET DEPLOYED] ${name} -> ${receipt.contractAddress} (tx=${hash})`);
  }

  const outPath = resolve(outDir, `${chainId}.json`);
  writeFileSync(
    outPath,
    JSON.stringify(
      {
        mode: "live-rpc",
        chainId,
        rpcUrl,
        deployer: account.address,
        deployedAt: new Date().toISOString(),
        contracts: records,
      },
      null,
      2
    )
  );
  console.log(`Saved manifest: ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
