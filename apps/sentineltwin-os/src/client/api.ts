import type { ApiResponse, AuditEntry, AuditVerificationResult, SystemHealth } from "@hackathon/core";
import type {
  AuditExportResponse,
  ContractsApiPayload,
  DigitalTwinState,
  EmergencyPlaybook,
  EnforcementMode,
  ExploitFinding,
  RedTeamAgentId,
  RedTeamAttackRun,
  SentinelTwinState,
  ShockType,
  SynthesizedInvariant,
  UpgradeClearanceCertificate,
  UpgradeProposal,
} from "../shared/types.js";

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });
  const body = (await res.json()) as ApiResponse<T>;
  if (!res.ok || !body.ok || body.data === undefined) {
    throw new Error(body.error ?? `Request failed (${res.status})`);
  }
  return body.data;
}

export const sentinelApi = {
  getHealth: () => requestJson<SystemHealth & { contractsCompiled: number }>("/api/health"),
  getState: () => requestJson<SentinelTwinState>("/api/state"),
  getContracts: () => requestJson<ContractsApiPayload>("/api/contracts"),
  applyShock: (shock: ShockType) =>
    requestJson<{ twin: DigitalTwinState; state: SentinelTwinState }>("/api/twin/shock", {
      method: "POST",
      body: JSON.stringify({ shock }),
    }),
  runRedTeam: (agentIds?: RedTeamAgentId[]) =>
    requestJson<{ run: RedTeamAttackRun; findings: ExploitFinding[]; state: SentinelTwinState }>(
      "/api/redteam/run",
      {
        method: "POST",
        body: JSON.stringify(agentIds ? { agentIds } : {}),
      }
    ),
  synthesizeInvariant: (findingId: string, enforcementMode: EnforcementMode = "HARD_REVERT") =>
    requestJson<{ invariant: SynthesizedInvariant; state: SentinelTwinState }>(
      "/api/invariants/synthesize",
      {
        method: "POST",
        body: JSON.stringify({ findingId, enforcementMode }),
      }
    ),
  patchInvariant: (id: string, patch: { enforcementMode?: EnforcementMode; active?: boolean }) =>
    requestJson<{ invariant: SynthesizedInvariant; state: SentinelTwinState }>(
      `/api/invariants/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: JSON.stringify(patch),
      }
    ),
  evaluateUpgrade: (id: string) =>
    requestJson<{
      upgrade: UpgradeProposal;
      certificate: UpgradeClearanceCertificate;
      state: SentinelTwinState;
    }>(`/api/upgrades/${encodeURIComponent(id)}/evaluate`, {
      method: "POST",
    }),
  executePlaybook: (id: string) =>
    requestJson<{ playbook: EmergencyPlaybook; state: SentinelTwinState }>(
      `/api/playbooks/${encodeURIComponent(id)}/execute`,
      {
        method: "POST",
      }
    ),
  getAudit: (limit = 40) =>
    requestJson<{ verification: AuditVerificationResult; entries: AuditEntry[] }>(
      `/api/audit?limit=${limit}`
    ),
  exportAudit: () => requestJson<AuditExportResponse>("/api/audit/export"),
};
