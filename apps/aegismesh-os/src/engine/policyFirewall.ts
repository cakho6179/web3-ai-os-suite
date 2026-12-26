import {
  encodeAbiCall,
  evaluatePolicyStack,
  hashCanonicalPayload,
  signEip712Artifact,
  type AddressHex,
  type Eip712SignatureEnvelope,
  type PolicyEvalRequest,
  type PolicyEvalResult,
  type PolicyRule7579,
} from "@hackathon/web3-core";
import { compileContractByName } from "@hackathon/web3-core/contracts";
import { getAddress, type Abi, type Hex } from "viem";
import type { EscalationApproval, SessionGrant7715 } from "../shared/types.js";

export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConflictError";
  }
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

function getPolicyGuardAbi(): Abi {
  const artifact = compileContractByName("ERC7579PolicyGuard");
  return artifact.abi as Abi;
}

function normalizeSelector(selector: string): Hex {
  const cleaned = selector.trim().toLowerCase();
  if (/^0x[0-9a-f]{8}$/.test(cleaned)) {
    return cleaned as Hex;
  }
  return "0x00000000";
}

export function encodeValidateExecutionCall(params: {
  sessionKey: AddressHex;
  target: AddressHex;
  selector: string;
  amountUsdc: number;
  slippageBps: number;
  currentDrawdownBps: number;
}): { calldata: Hex; selector: Hex } {
  const abi = getPolicyGuardAbi();
  const amountMicro = BigInt(Math.max(0, Math.round(params.amountUsdc * 1_000_000)));
  const clampedSlippage = Math.max(0, Math.min(65535, Math.round(params.slippageBps)));
  const clampedDrawdown = Math.max(0, Math.min(65535, Math.round(params.currentDrawdownBps)));
  return encodeAbiCall({
    abi,
    functionName: "validateExecution",
    args: [
      getAddress(params.sessionKey.toLowerCase()),
      getAddress(params.target.toLowerCase()),
      normalizeSelector(params.selector),
      amountMicro,
      clampedSlippage,
      clampedDrawdown,
    ],
  });
}

export function encodeInstallSessionPolicyCall(policy: PolicyRule7579): Hex {
  const abi = getPolicyGuardAbi();
  const expiresEpochSec = BigInt(Math.max(1, Math.floor(Date.parse(policy.expiresAt) / 1000)));
  const { calldata } = encodeAbiCall({
    abi,
    functionName: "installSessionPolicy",
    args: [
      getAddress(policy.sessionKey.toLowerCase()),
      BigInt(Math.max(1, Math.round(policy.maxPerTxUsdc * 1_000_000))),
      BigInt(Math.max(1, Math.round(policy.maxDailyUsdc * 1_000_000))),
      expiresEpochSec,
      Math.max(0, Math.min(65535, Math.round(policy.maxSlippageBps))),
      Math.max(0, Math.min(65535, Math.round(policy.maxDrawdownBps))),
    ],
  });
  return calldata;
}

export function encodeRevokeSessionKeyCall(sessionKey: AddressHex): Hex {
  const abi = getPolicyGuardAbi();
  const { calldata } = encodeAbiCall({
    abi,
    functionName: "revokeSessionKey",
    args: [getAddress(sessionKey.toLowerCase())],
  });
  return calldata;
}

export async function createSignedSessionGrant(
  policy: PolicyRule7579,
  grantId: string
): Promise<SessionGrant7715> {
  const scopeSummary = `maxTx=$${policy.maxPerTxUsdc} · daily=$${policy.maxDailyUsdc} · slip<=${policy.maxSlippageBps}bps · dd<=${policy.maxDrawdownBps}bps · ${policy.allowedSelectors.length} selectors`;
  const grantCalldata = encodeInstallSessionPolicyCall(policy);
  const signatureEnvelope = await signEip712Artifact({
    accountKey: "principal",
    domainName: "AegisMeshERC7715Session",
    domainVersion: "1",
    chainId: 84532,
    primaryType: "SessionGrant",
    types: {
      SessionGrant: [
        { name: "grantId", type: "string" },
        { name: "policyId", type: "string" },
        { name: "sessionKey", type: "address" },
        { name: "maxPerTxMicroUsdc", type: "uint256" },
        { name: "maxDailyMicroUsdc", type: "uint256" },
        { name: "expiresAt", type: "string" },
        { name: "allowedSelectorsHash", type: "bytes32" },
      ],
    },
    message: {
      grantId,
      policyId: policy.id,
      sessionKey: policy.sessionKey,
      maxPerTxMicroUsdc: String(Math.round(policy.maxPerTxUsdc * 1_000_000)),
      maxDailyMicroUsdc: String(Math.round(policy.maxDailyUsdc * 1_000_000)),
      expiresAt: policy.expiresAt,
      allowedSelectorsHash: hashCanonicalPayload(policy.allowedSelectors),
    },
  });

  return {
    id: grantId,
    policyId: policy.id,
    policyName: policy.name,
    principal: policy.principal,
    sessionKey: policy.sessionKey,
    status: policy.active ? "active" : "revoked",
    scopeSummary,
    expiresAt: policy.expiresAt,
    grantCalldata,
    signatureEnvelope,
    createdAt: new Date().toISOString(),
  };
}

export function evaluateWithCalldata(
  policy: PolicyRule7579,
  req: PolicyEvalRequest
): { evalResult: PolicyEvalResult; calldata: Hex } {
  const evalResult = evaluatePolicyStack(policy, req);
  const { calldata } = encodeValidateExecutionCall({
    sessionKey: policy.sessionKey,
    target: req.target,
    selector: req.selector,
    amountUsdc: req.amountUsdc,
    slippageBps: req.slippageBps,
    currentDrawdownBps: req.currentDrawdownBps,
  });
  return { evalResult, calldata };
}

export function revokeSessionGrant(
  session: SessionGrant7715,
  policy?: PolicyRule7579
): { session: SessionGrant7715; policy?: PolicyRule7579 } {
  if (session.status === "revoked") {
    throw new ConflictError(`Session ${session.id} is already revoked.`);
  }
  const now = new Date().toISOString();
  const revokeCalldata = encodeRevokeSessionKeyCall(session.sessionKey);
  const updatedSession: SessionGrant7715 = {
    ...session,
    status: "revoked",
    revokedAt: now,
    revokeCalldata,
  };
  const updatedPolicy = policy ? { ...policy, active: false } : undefined;
  return { session: updatedSession, policy: updatedPolicy };
}

export async function signApprovalDecision(params: {
  approval: EscalationApproval;
  decision: "approve" | "reject";
  reviewer: string;
}): Promise<{ approval: EscalationApproval; receipt: Eip712SignatureEnvelope }> {
  if (params.approval.status !== "pending") {
    throw new ConflictError(
      `Approval ${params.approval.id} has already been decided (${params.approval.status}).`
    );
  }
  const decidedAt = new Date().toISOString();
  const receipt = await signEip712Artifact({
    accountKey: "guardian",
    domainName: "AegisMeshApprovalGate",
    domainVersion: "1",
    chainId: 84532,
    primaryType: "ApprovalDecision",
    types: {
      ApprovalDecision: [
        { name: "approvalId", type: "string" },
        { name: "runId", type: "string" },
        { name: "decision", type: "string" },
        { name: "reviewer", type: "string" },
        { name: "target", type: "address" },
        { name: "selector", type: "string" },
        { name: "amountMicroUsdc", type: "uint256" },
        { name: "decidedAt", type: "string" },
      ],
    },
    message: {
      approvalId: params.approval.id,
      runId: params.approval.runId,
      decision: params.decision,
      reviewer: params.reviewer,
      target: params.approval.target,
      selector: params.approval.selector,
      amountMicroUsdc: String(Math.round(params.approval.amountUsdc * 1_000_000)),
      decidedAt,
    },
  });

  const updated: EscalationApproval = {
    ...params.approval,
    status: params.decision === "approve" ? "approved" : "rejected",
    reviewer: params.reviewer,
    decisionReceipt: receipt,
    decidedAt,
  };
  return { approval: updated, receipt };
}
