import { AiAdapter } from "@hackathon/core";
import {
  inspectLiveContractAddress,
  type AddressHex,
  type BytecodeInspectionReport,
} from "@hackathon/web3-core";
import { compileCustomSolidity } from "@hackathon/web3-core/contracts";
import type {
  SolidityAnalysisReport,
  SolidityVulnerabilityFinding,
} from "../shared/types.js";

const aiAdapter = new AiAdapter();

function scanBytecodeOpcodes(bytecodeHex: string): {
  delegatecall: boolean;
  selfdestruct: boolean;
  origin: boolean;
} {
  const hex = bytecodeHex.toLowerCase().replace(/^0x/, "");
  const bytes: number[] = [];
  for (let i = 0; i + 1 < hex.length; i += 2) {
    const b = Number.parseInt(hex.slice(i, i + 2), 16);
    if (!Number.isNaN(b)) bytes.push(b);
  }
  let delegatecall = false;
  let selfdestruct = false;
  let origin = false;

  for (let i = 0; i < bytes.length; i++) {
    const op = bytes[i];
    if (op === undefined) continue;
    // Skip PUSH1..PUSH32 immediate operands
    if (op >= 0x60 && op <= 0x7f) {
      i += op - 0x5f;
      continue;
    }
    if (op === 0xf4) delegatecall = true;
    if (op === 0xff) selfdestruct = true;
    if (op === 0x32) origin = true;
  }

  return { delegatecall, selfdestruct, origin };
}

function findLineNumber(source: string, pattern: RegExp): number | undefined {
  const lines = source.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (pattern.test(lines[i] ?? "")) return i + 1;
  }
  return undefined;
}

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
}

function extractFunctionBlocks(source: string): Array<{
  name: string;
  header: string;
  body: string;
  startLine: number;
}> {
  const blocks: Array<{ name: string; header: string; body: string; startLine: number }> = [];
  const fnRegex = /\bfunction\s+([A-Za-z_][A-Za-z0-9_]*)\s*\([^)]*\)[^{;]*\{/g;
  let match: RegExpExecArray | null;

  while ((match = fnRegex.exec(source)) !== null) {
    const header = match[0];
    const name = match[1] ?? "unknown";
    const startIdx = match.index + header.length - 1;
    let depth = 0;
    let endIdx = startIdx;
    for (let i = startIdx; i < source.length; i++) {
      const ch = source[i];
      if (ch === "{") depth += 1;
      else if (ch === "}") {
        depth -= 1;
        if (depth === 0) {
          endIdx = i;
          break;
        }
      }
    }
    const lineBefore = source.slice(0, match.index).split(/\r?\n/).length;
    blocks.push({
      name,
      header,
      body: source.slice(startIdx + 1, endIdx),
      startLine: lineBefore,
    });
  }

  return blocks;
}

const SEVERITY_WEIGHT: Record<SolidityVulnerabilityFinding["severity"], number> = {
  critical: 26,
  high: 18,
  medium: 10,
  low: 4,
};

export async function analyzeCustomSolidity(input: {
  contractName: string;
  source: string;
}): Promise<SolidityAnalysisReport> {
  const artifact = compileCustomSolidity(input.contractName, input.source);
  const cleanSource = stripComments(input.source);
  const bytecodeFlags = scanBytecodeOpcodes(artifact.bytecode);
  const fnBlocks = extractFunctionBlocks(cleanSource);

  const findings: SolidityVulnerabilityFinding[] = [];
  const recommendedSet = new Set<string>();

  // 1. tx.origin authentication
  if (/\btx\.origin\b/.test(cleanSource) || bytecodeFlags.origin) {
    findings.push({
      id: "SOL-TX-ORIGIN",
      title: "tx.origin Authorization Phishing Risk",
      severity: "high",
      source: bytecodeFlags.origin && /\btx\.origin\b/.test(cleanSource)
        ? "source+bytecode"
        : bytecodeFlags.origin
        ? "bytecode"
        : "source",
      line: findLineNumber(input.source, /\btx\.origin\b/),
      detail:
        "Contract references tx.origin (opcode 0x32 ORIGIN). An attacker contract can trick an authorized EOA into forwarding calls.",
      recommendation:
        "Replace tx.origin checks with msg.sender and explicit role modifiers (onlyOwner / onlyGuardian).",
    });
    recommendedSet.add("INV_AUTH_MSG_SENDER: require(msg.sender == guardian) with zero tx.origin usage");
  }

  // 2. delegatecall hazard
  if (/\.delegatecall\b/.test(cleanSource) || bytecodeFlags.delegatecall) {
    findings.push({
      id: "SOL-DELEGATECALL",
      title: "Arbitrary / Mutable DELEGATECALL Execution",
      severity: "critical",
      source: bytecodeFlags.delegatecall && /\.delegatecall\b/.test(cleanSource)
        ? "source+bytecode"
        : bytecodeFlags.delegatecall
        ? "bytecode"
        : "source",
      line: findLineNumber(input.source, /\.delegatecall\b/),
      detail:
        "Detected DELEGATECALL (opcode 0xF4). Executes foreign code inside this contract's storage context, risking full takeover.",
      recommendation:
        "Restrict implementation target via immutable address or timelocked EIP-1967 governance gate + ERC-7579 policy check.",
    });
    recommendedSet.add("INV_GOV_TIMELOCK: delegatecall targets must be allowlisted & timelocked >= 24h");
  }

  // 3. selfdestruct / suicide
  if (/\bselfdestruct\b|\bsuicide\b/.test(cleanSource) || bytecodeFlags.selfdestruct) {
    findings.push({
      id: "SOL-SELFDESTRUCT",
      title: "SELFDESTRUCT Kill-Switch Present",
      severity: "critical",
      source: bytecodeFlags.selfdestruct && /\bselfdestruct\b|\bsuicide\b/.test(cleanSource)
        ? "source+bytecode"
        : bytecodeFlags.selfdestruct
        ? "bytecode"
        : "source",
      line: findLineNumber(input.source, /\bselfdestruct\b|\bsuicide\b/),
      detail:
        "Detected SELFDESTRUCT (opcode 0xFF). Can wipe runtime code or force-send ETH into invariant-sensitive contracts (deprecated post-Cancun).",
      recommendation:
        "Remove selfdestruct and replace with pauseable circuit-breaker semantics (emergencyPause).",
    });
    recommendedSet.add("INV_NO_SELFDESTRUCT: enforce immutable runtime bytecode with pause-only emergency stop");
  }

  // 4. Low-level .call without reentrancy guard + 5. State update after call (CEI)
  for (const fn of fnBlocks) {
    const callMatch = /\.(call|callcode)\s*(\{|\()/.exec(fn.body);
    const hasReentrancyGuard = /\b(nonReentrant|noReentrant|_locked|locked|ReentrancyGuard)\b/.test(
      fn.header + " " + fn.body
    );

    if (callMatch && !hasReentrancyGuard) {
      findings.push({
        id: `SOL-CALL-NOREENT-${fn.name.toUpperCase()}`,
        title: `Low-Level .call Without Reentrancy Guard (${fn.name})`,
        severity: "high",
        source: "source",
        line: fn.startLine,
        detail: `Function "${fn.name}()" performs an external low-level .call without a nonReentrant / mutex guard.`,
        recommendation: `Add a nonReentrant modifier and hook InvariantCircuitBreakerHook.checkAndGuard() before releasing value in ${fn.name}().`,
      });
      recommendedSet.add(
        `INV_MAX_BLOCK_OUTFLOW: outflowAmount * 10000 <= tvlBefore * 500 (guarding ${fn.name}())`
      );
    }

    if (callMatch && callMatch.index !== undefined) {
      const afterCall = fn.body.slice(callMatch.index + callMatch[0].length);
      const stateWriteAfterCall = /\b([A-Za-z_][A-Za-z0-9_]*)\s*(\[[^\]]+\])?\s*(\+|-|\*|\/)?=(?!=)/.test(
        afterCall
      );
      if (stateWriteAfterCall) {
        findings.push({
          id: `SOL-CEI-${fn.name.toUpperCase()}`,
          title: `State Update After External Call — CEI Violation (${fn.name})`,
          severity: "critical",
          source: "source",
          line: fn.startLine,
          detail: `Function "${fn.name}()" mutates storage/balances after executing an external .call, exposing a classic reentrancy drain vector.`,
          recommendation:
            "Follow Checks-Effects-Interactions: deduct balances and emit events before any external value transfer.",
        });
        recommendedSet.add(
          `INV_MIN_COLLATERAL_RATIO: postCollateralRatioBps >= 11500 after ${fn.name}()`
        );
      }
    }

    // 6. Missing access control on sensitive setters / privileged actions
    const isSensitiveName =
      /^(set|update|change|upgrade|pause|unpause|mint|burn|sweep|rescue|drain|withdrawCap|configure|initialize|destroy)/i.test(
        fn.name
      );
    const isPublicOrExternal = /\b(public|external)\b/.test(fn.header);
    const isViewOrPure = /\b(view|pure)\b/.test(fn.header);
    const hasAccessControl =
      /\b(onlyOwner|onlyGuardian|onlyAdmin|onlyRole|onlyGovernance|onlyTimelock|auth|require\s*\(\s*msg\.sender\s*==|if\s*\(\s*msg\.sender\s*!=)/i.test(
        fn.header + " " + fn.body
      );

    if (isSensitiveName && isPublicOrExternal && !isViewOrPure && !hasAccessControl) {
      findings.push({
        id: `SOL-ACCESS-${fn.name.toUpperCase()}`,
        title: `Missing Access Control on Sensitive Function (${fn.name})`,
        severity: "high",
        source: "source",
        line: fn.startLine,
        detail: `Public/external function "${fn.name}()" modifies privileged parameters without an owner/role check.`,
        recommendation: `Add onlyGuardian / onlyOwner modifier (or timelock governance gate) to "${fn.name}()".`,
      });
      recommendedSet.add(
        `INV_PRIVILEGED_SETTER: restrict ${fn.name}() strictly to guardian/timelock multisig`
      );
    }
  }

  // 7. Unchecked arithmetic
  if (/\bunchecked\s*\{/.test(cleanSource)) {
    findings.push({
      id: "SOL-UNCHECKED-MATH",
      title: "Unchecked Arithmetic Block Detected",
      severity: "medium",
      source: "source",
      line: findLineNumber(input.source, /\bunchecked\s*\{/),
      detail:
        "Contract uses unchecked { ... } bypassing Solidity 0.8 overflow/underflow revert protection.",
      recommendation:
        "Audit bounds explicitly before entering unchecked blocks or remove unchecked unless strictly proven safe.",
    });
    recommendedSet.add("INV_CONSERVATION_SUM: totalAssets >= totalLiabilities across deposit/redeem paths");
  }

  const compileErrors = artifact.errors;
  const warnings = artifact.warnings;
  let riskScore = findings.reduce((sum, f) => sum + SEVERITY_WEIGHT[f.severity], 0);
  if (compileErrors.length > 0) riskScore = Math.max(riskScore, 35);
  riskScore = Math.min(100, riskScore);

  const recommendedInvariants =
    recommendedSet.size > 0
      ? Array.from(recommendedSet)
      : [
          "INV_MAX_BLOCK_OUTFLOW: (outflowAmount * 10000) <= (tvlBefore * 500)",
          "INV_MAX_ORACLE_DEVIATION: abs(spotPrice - twapPrice) * 10000 <= twapPrice * 150",
          "INV_MIN_COLLATERAL_RATIO: postCollateralRatioBps >= 11500",
        ];

  const deterministicSummary = () => {
    if (compileErrors.length > 0) {
      return `solc ${artifact.compilerVersion} reported ${compileErrors.length} compile error(s) in ${artifact.name}. Static source heuristics flagged ${findings.length} issue(s) (risk score ${riskScore}/100). Fix compile errors and apply recommended invariants before deployment.`;
    }
    if (findings.length === 0) {
      return `${artifact.name} compiled cleanly (${artifact.bytecodeSizeBytes} bytes, ${Object.keys(artifact.selectors).length} selectors) with 0 high/critical static vulnerabilities detected. Maintain runtime HARD_REVERT circuit-breaker monitoring for defense in depth.`;
    }
    const criticalCount = findings.filter((f) => f.severity === "critical").length;
    const highCount = findings.filter((f) => f.severity === "high").length;
    return `${artifact.name} compiled (${artifact.bytecodeSizeBytes} bytes) with risk score ${riskScore}/100: detected ${findings.length} finding(s) (${criticalCount} critical, ${highCount} high). Deploy InvariantCircuitBreakerHook in HARD_REVERT mode and remediate flagged paths before mainnet rollout.`;
  };

  const aiResult = await aiAdapter.analyzeStructured<{ summary: string }>({
    systemPrompt:
      "You are a senior smart-contract security auditor for SentinelTwin OS. Return strictly JSON: {\"summary\":\"<concise 2-3 sentence executive audit summary>\"}.",
    userPrompt: JSON.stringify({
      contractName: artifact.name,
      compilerVersion: artifact.compilerVersion,
      bytecodeSizeBytes: artifact.bytecodeSizeBytes,
      compileErrorCount: compileErrors.length,
      riskScore,
      findings: findings.map((f) => ({ id: f.id, severity: f.severity, title: f.title })),
      recommendedInvariants,
    }),
    fallback: () => ({ summary: deterministicSummary() }),
    validate: (raw) => {
      if (raw && typeof raw === "object" && typeof (raw as { summary?: unknown }).summary === "string") {
        return { summary: (raw as { summary: string }).summary };
      }
      return { summary: deterministicSummary() };
    },
    timeoutMs: 6000,
  });

  return {
    contractName: artifact.name,
    compilerVersion: artifact.compilerVersion,
    compileErrors,
    warnings,
    bytecodeSizeBytes: artifact.bytecodeSizeBytes,
    selectors: artifact.selectors,
    findings,
    recommendedInvariants,
    riskScore,
    aiSummary: aiResult.output.summary,
    aiMode: aiResult.mode,
  };
}

export async function inspectAddressBytecode(
  address: AddressHex,
  rpcUrl?: string
): Promise<BytecodeInspectionReport> {
  return inspectLiveContractAddress(address, rpcUrl);
}
