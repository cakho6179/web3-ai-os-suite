import { randomUUID } from "node:crypto";
import type {
  ApprovalItem,
  CrewState,
  FieldDiff,
  PlannedMutation,
  ProductionRecords,
  RollbackRecord,
  StateSnapshot,
} from "../shared/types.js";

function findRecordById(
  records: ProductionRecords,
  table: keyof ProductionRecords,
  recordId: string
): Record<string, unknown> | undefined {
  const rows = records[table] as unknown as Array<Record<string, unknown>>;
  return rows.find((row) => row.id === recordId);
}

function replaceRecord(
  records: ProductionRecords,
  table: keyof ProductionRecords,
  recordId: string,
  nextRecord: Record<string, unknown>
): boolean {
  const rows = records[table] as unknown as Array<Record<string, unknown>>;
  const idx = rows.findIndex((row) => row.id === recordId);
  if (idx === -1) return false;
  rows[idx] = structuredClone(nextRecord);
  return true;
}

export function computeDiffs(
  table: keyof ProductionRecords,
  recordId: string,
  before: Record<string, unknown>,
  after: Record<string, unknown>
): FieldDiff[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const diffs: FieldDiff[] = [];
  for (const key of keys) {
    const prev = before[key];
    const next = after[key];
    if (JSON.stringify(prev) !== JSON.stringify(next)) {
      diffs.push({
        table,
        recordId,
        field: key,
        before: prev,
        after: next,
      });
    }
  }
  return diffs;
}

function sanitizePatch(patch: Record<string, unknown>): Record<string, unknown> {
  const forbidden = new Set(["id", "__proto__", "constructor", "prototype"]);
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (forbidden.has(key)) {
      throw new Error(`Forbidden patch field "${key}" cannot be mutated.`);
    }
    cleaned[key] = structuredClone(value);
  }
  return cleaned;
}

export function capturePreState(
  records: ProductionRecords,
  mutation: PlannedMutation
): { preSnapshot: Record<string, unknown>; projectedAfter: Record<string, unknown>; diffs: FieldDiff[] } {
  const existing = findRecordById(records, mutation.table, mutation.recordId);
  if (!existing) {
    throw new Error(
      `Target record "${mutation.recordId}" not found in table "${mutation.table}"`
    );
  }
  const safePatch = sanitizePatch(mutation.patch);
  const preSnapshot = structuredClone(existing);
  const projectedAfter = {
    ...structuredClone(existing),
    ...safePatch,
  };
  const diffs = computeDiffs(mutation.table, mutation.recordId, preSnapshot, projectedAfter);
  return { preSnapshot, projectedAfter, diffs };
}

export function createApprovalForMutation(params: {
  records: ProductionRecords;
  sessionId: string;
  missionId: string;
  missionCode: string;
  stepId: string;
  agentId: string;
  agentName: string;
  tool: string;
  mutation: PlannedMutation;
  riskRationale: string;
  severity?: ApprovalItem["severity"];
  timestamp?: string;
}): ApprovalItem {
  const { preSnapshot, diffs } = capturePreState(params.records, params.mutation);
  return {
    id: `apr-${randomUUID().slice(0, 8)}`,
    sessionId: params.sessionId,
    missionId: params.missionId,
    missionCode: params.missionCode,
    stepId: params.stepId,
    agentId: params.agentId,
    agentName: params.agentName,
    tool: params.tool,
    severity: params.severity ?? "high",
    summary: params.mutation.description,
    riskRationale: params.riskRationale,
    mutation: structuredClone(params.mutation),
    preSnapshot,
    proposedDiff: diffs,
    status: "pending",
    createdAt: params.timestamp ?? new Date().toISOString(),
  };
}

export function applyApprovedMutation(
  state: CrewState,
  approval: ApprovalItem,
  decidedBy: string,
  reason: string,
  timestamp = new Date().toISOString()
): StateSnapshot {
  const currentRecord = findRecordById(
    state.records,
    approval.mutation.table,
    approval.mutation.recordId
  );
  if (!currentRecord) {
    throw new Error(
      `Cannot apply mutation: record "${approval.mutation.recordId}" missing from "${approval.mutation.table}"`
    );
  }

  if (JSON.stringify(currentRecord) !== JSON.stringify(approval.preSnapshot)) {
    throw new Error(
      `CONFLICT: Record "${approval.mutation.recordId}" in "${approval.mutation.table}" changed after approval snapshot was captured.`
    );
  }

  const safePatch = sanitizePatch(approval.mutation.patch);
  const beforeState = structuredClone(currentRecord);
  const afterState = {
    ...structuredClone(currentRecord),
    ...safePatch,
  };

  replaceRecord(
    state.records,
    approval.mutation.table,
    approval.mutation.recordId,
    afterState
  );

  const snapshot: StateSnapshot = {
    id: `snp-${randomUUID().slice(0, 8)}`,
    sessionId: approval.sessionId,
    missionId: approval.missionId,
    stepId: approval.stepId,
    table: approval.mutation.table,
    recordId: approval.mutation.recordId,
    beforeState,
    afterState,
    capturedAt: timestamp,
    reverted: false,
  };

  state.snapshots.unshift(snapshot);

  approval.status = "approved";
  approval.decidedBy = decidedBy;
  approval.decisionReason = reason;
  approval.decidedAt = timestamp;

  const mission = state.missions.find((m) => m.id === approval.missionId);
  if (mission) {
    const step = mission.steps.find((s) => s.id === approval.stepId);
    if (step) {
      step.status = "applied";
      step.executedAt = timestamp;
    }
    const pendingApprovals = state.approvals.some(
      (a) => a.missionId === mission.id && a.status === "pending"
    );
    if (!pendingApprovals) {
      mission.status = "completed";
    }
    mission.updatedAt = timestamp;
  }

  const session = state.sessions.find((s) => s.id === approval.sessionId);
  if (session) {
    session.snapshotCount = state.snapshots.filter(
      (sn) => sn.sessionId === session.id && !sn.reverted
    ).length;
    session.canRollback = session.snapshotCount > 0;
    const stillPending = state.approvals.some(
      (a) => a.sessionId === session.id && a.status === "pending"
    );
    session.status = stillPending ? "awaiting_approval" : "committed";
    session.lastActivityAt = timestamp;
  }

  return snapshot;
}

export function rejectApproval(
  state: CrewState,
  approval: ApprovalItem,
  decidedBy: string,
  reason: string,
  timestamp = new Date().toISOString()
): void {
  approval.status = "rejected";
  approval.decidedBy = decidedBy;
  approval.decisionReason = reason;
  approval.decidedAt = timestamp;

  const mission = state.missions.find((m) => m.id === approval.missionId);
  if (mission) {
    const step = mission.steps.find((s) => s.id === approval.stepId);
    if (step) {
      step.status = "blocked";
      step.executedAt = timestamp;
    }
    mission.status = "blocked";
    mission.blockedReason = `Rejected by ${decidedBy}: ${reason}`;
    mission.updatedAt = timestamp;
  }

  const session = state.sessions.find((s) => s.id === approval.sessionId);
  if (session) {
    session.status = "blocked";
    session.lastActivityAt = timestamp;
  }
}

export function rollbackSession(
  state: CrewState,
  sessionId: string,
  actor: string,
  reason: string,
  timestamp = new Date().toISOString()
): RollbackRecord {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) {
    throw new Error(`Session "${sessionId}" not found`);
  }

  // Restore snapshots in reverse chronological order (LIFO) for exact restoration
  const activeSnapshots = state.snapshots
    .filter((sn) => sn.sessionId === sessionId && !sn.reverted)
    .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));

  if (activeSnapshots.length === 0) {
    throw new Error(`Session "${sessionId}" has no committed state snapshots to roll back`);
  }

  const allDiffs: FieldDiff[] = [];

  for (const snap of activeSnapshots) {
    const current = findRecordById(state.records, snap.table, snap.recordId);
    if (current) {
      const diffs = computeDiffs(snap.table, snap.recordId, current, snap.beforeState);
      allDiffs.push(...diffs);
      replaceRecord(state.records, snap.table, snap.recordId, snap.beforeState);
    }
    snap.reverted = true;
  }

  session.status = "rolled_back";
  session.snapshotCount = 0;
  session.canRollback = false;
  session.lastActivityAt = timestamp;

  const mission = state.missions.find((m) => m.id === session.missionId);
  if (mission) {
    mission.status = "rolled_back";
    mission.updatedAt = timestamp;
    for (const step of mission.steps) {
      if (step.status === "applied") {
        step.status = "reverted";
      }
    }
  }

  const rollbackRecord: RollbackRecord = {
    id: `rbk-${randomUUID().slice(0, 8)}`,
    sessionId: session.id,
    missionId: session.missionId,
    missionCode: session.missionCode,
    actor,
    reason,
    restoredCount: activeSnapshots.length,
    diffs: allDiffs,
    rolledBackAt: timestamp,
  };

  state.rollbacks.unshift(rollbackRecord);
  return rollbackRecord;
}
