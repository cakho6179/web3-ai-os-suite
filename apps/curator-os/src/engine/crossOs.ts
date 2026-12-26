import type {
  CrossOsPeerCheck,
  CrossOsVerificationReport,
  CuratedVault,
  RebalanceProposal,
} from "../shared/types.js";

export interface CrossOsOptions {
  sentinelUrl?: string;
  aegisUrl?: string;
  apiKey?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

async function callPeer(input: {
  service: CrossOsPeerCheck["service"];
  url: string;
  body: Record<string, unknown>;
  apiKey?: string;
  timeoutMs: number;
  fetchFn: typeof fetch;
}): Promise<CrossOsPeerCheck> {
  const start = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs);

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (input.apiKey?.trim()) {
    headers.Authorization = `Bearer ${input.apiKey.trim()}`;
    headers["X-API-Key"] = input.apiKey.trim();
  }

  try {
    const res = await input.fetchFn(input.url, {
      method: "POST",
      headers,
      body: JSON.stringify(input.body),
      signal: controller.signal,
    });
    const latencyMs = Math.max(0.1, Number((performance.now() - start).toFixed(1)));
    const payload = (await res.json().catch(() => null)) as
      | {
          ok?: boolean;
          error?: string;
          data?: {
            safe?: boolean;
            blocked?: boolean;
            authorized?: boolean;
            approved?: boolean;
            allowed?: boolean;
            decision?: string;
            verdict?: string;
            reason?: string;
            summary?: string;
          };
        }
      | null;

    if (!res.ok) {
      return {
        service: input.service,
        url: input.url,
        reachable: true,
        approved: false,
        httpStatus: res.status,
        latencyMs,
        summary: payload?.error ?? `Peer returned HTTP ${res.status}`,
        error: `HTTP ${res.status}`,
        raw: payload ?? undefined,
      };
    }

    const d = payload?.data;
    const explicitlyRejected =
      d?.blocked === true ||
      d?.safe === false ||
      d?.authorized === false ||
      d?.approved === false ||
      d?.allowed === false ||
      d?.decision === "BLOCK" ||
      d?.verdict === "BLOCKED";
    const approved =
      !explicitlyRejected &&
      (d?.safe === true ||
        d?.authorized === true ||
        d?.approved === true ||
        d?.allowed === true ||
        d?.decision === "ALLOW" ||
        d?.verdict === "PASS");

    return {
      service: input.service,
      url: input.url,
      reachable: true,
      approved,
      httpStatus: res.status,
      latencyMs,
      summary:
        d?.reason ??
        d?.summary ??
        (approved
          ? `${input.service} approved cross-OS verification.`
          : `${input.service} rejected cross-OS verification.`),
      raw: payload ?? undefined,
    };
  } catch (err) {
    const latencyMs = Math.max(0.1, Number((performance.now() - start).toFixed(1)));
    const msg = err instanceof Error ? err.message : "Peer unreachable";
    return {
      service: input.service,
      url: input.url,
      reachable: false,
      approved: false,
      latencyMs,
      summary: `${input.service} offline or unreachable (${msg}).`,
      error: msg,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function verifyProposalCrossOs(
  vault: CuratedVault,
  proposal: RebalanceProposal,
  options?: CrossOsOptions
): Promise<CrossOsVerificationReport> {
  const sentinelBase = (
    options?.sentinelUrl ??
    process.env.SENTINEL_URL ??
    "http://127.0.0.1:4105"
  ).replace(/\/+$/, "");
  const aegisBase = (
    options?.aegisUrl ??
    process.env.AEGIS_URL ??
    "http://127.0.0.1:4104"
  ).replace(/\/+$/, "");
  const apiKey = options?.apiKey ?? process.env.API_KEY;
  const timeoutMs = options?.timeoutMs ?? 3_000;
  const fetchFn = options?.fetchFn ?? globalThis.fetch;

  const totalDeltaUsd = proposal.allocations.reduce(
    (sum, a) => sum + Math.max(0, Math.abs(a.deltaUsd)),
    0
  );
  const vaultTotalAssetsUsd =
    vault.markets.reduce((sum, m) => sum + m.allocatedUsd, 0) + vault.idleLiquidityUsd;
  const postAllocatedUsd = proposal.allocations.reduce(
    (sum, a) => sum + a.proposedAllocatedUsd,
    0
  );
  const tvlUsd = Math.max(1, Math.round(vaultTotalAssetsUsd));
  const netOutflowUsd = Math.max(
    0,
    Math.round(vaultTotalAssetsUsd - (proposal.idleLiquidityAfterUsd + postAllocatedUsd))
  );
  const postCollateralRatioBps = Math.max(
    11_500,
    Math.round(13_500 - proposal.badDebtAfterBps * 2)
  );
  const firstCall = proposal.encodedCalls[0];

  const [sentinelCheck, aegisCheck] = await Promise.all([
    callPeer({
      service: "sentineltwin-os",
      url: `${sentinelBase}/api/cross-os/verify-tx`,
      body: {
        originOs: "curator-os",
        proposalId: proposal.id,
        vaultId: vault.id,
        target: vault.vaultAddress,
        selector: firstCall?.selector ?? "0x00000000",
        calldata: firstCall?.calldata ?? "0x",
        rolePath: proposal.rolePath,
        tvlUsd,
        outflowUsd: netOutflowUsd,
        oracleDeviationBps: 25,
        postCollateralRatioBps,
        badDebtAfterBps: proposal.badDebtAfterBps,
        instantLiquidityPctAfter: proposal.instantLiquidityPctAfter,
      },
      apiKey,
      timeoutMs,
      fetchFn,
    }),
    callPeer({
      service: "aegismesh-os",
      url: `${aegisBase}/api/cross-os/authorize`,
      body: {
        originOs: "curator-os",
        proposalId: proposal.id,
        vaultId: vault.id,
        target: vault.vaultAddress,
        selector: firstCall?.selector ?? "0x00000000",
        amountUsdc: Math.round(totalDeltaUsd),
        rolePath: proposal.rolePath,
        guardrailsPassed: proposal.guardrailCheck.passed,
      },
      apiKey,
      timeoutMs,
      fetchFn,
    }),
  ]);

  return {
    proposalId: proposal.id,
    overallApproved:
      sentinelCheck.reachable &&
      sentinelCheck.approved &&
      aegisCheck.reachable &&
      aegisCheck.approved,
    sentinelCheck,
    aegisCheck,
    checkedAt: new Date().toISOString(),
  };
}
