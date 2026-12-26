import { hashCanonicalPayload } from "./crypto.js";
import type { PolicyEvalRequest, PolicyEvalResult, PolicyRule7579 } from "./types.js";

/**
 * Deterministic fail-closed ERC-7579 / ERC-7715 policy stack evaluator.
 * Runs completely outside the LLM loop so prompt injections cannot bypass it.
 */
export function evaluatePolicyStack(
  policy: PolicyRule7579,
  req: PolicyEvalRequest
): PolicyEvalResult {
  const start = performance.now();
  const violatedRules: string[] = [];
  const reasons: string[] = [];
  let escalate = false;

  if (!policy.active) {
    violatedRules.push("SESSION_REVOKED");
    reasons.push(`Session key ${policy.sessionKey} has been revoked.`);
  }

  const nowMs = req.nowIso ? Date.parse(req.nowIso) : Date.now();
  const expiresMs = Date.parse(policy.expiresAt);
  if (Number.isNaN(expiresMs) || nowMs > expiresMs) {
    violatedRules.push("SESSION_EXPIRED");
    reasons.push(`Session expired at ${policy.expiresAt}.`);
  }

  const normalizedTarget = req.target.toLowerCase();
  const allowedTargets = new Set(policy.allowedTargets.map((t) => t.toLowerCase()));
  if (!allowedTargets.has(normalizedTarget)) {
    violatedRules.push("TARGET_NOT_ALLOWED");
    reasons.push(`Target contract ${req.target} is outside ERC-7579 allowlist.`);
  }

  const normalizedSelector = req.selector.toLowerCase();
  const allowedSelectors = new Set(policy.allowedSelectors.map((s) => s.toLowerCase()));
  if (!allowedSelectors.has(normalizedSelector)) {
    violatedRules.push("SELECTOR_NOT_ALLOWED");
    reasons.push(`Function selector ${req.selector} is prohibited by session policy.`);
  }

  if (req.amountUsdc < 0 || !Number.isFinite(req.amountUsdc)) {
    violatedRules.push("INVALID_AMOUNT");
    reasons.push("Transaction amount must be a finite non-negative number.");
  } else {
    if (req.amountUsdc > policy.maxPerTxUsdc) {
      violatedRules.push("PER_TX_LIMIT_EXCEEDED");
      reasons.push(
        `Amount $${req.amountUsdc.toFixed(2)} exceeds per-tx cap $${policy.maxPerTxUsdc.toFixed(2)}.`
      );
    }
    if (policy.spentTodayUsdc + req.amountUsdc > policy.maxDailyUsdc) {
      violatedRules.push("DAILY_VELOCITY_EXCEEDED");
      reasons.push(
        `Rolling 24h spend $${(policy.spentTodayUsdc + req.amountUsdc).toFixed(2)} exceeds daily cap $${policy.maxDailyUsdc.toFixed(2)}.`
      );
    }
  }

  if (req.slippageBps > policy.maxSlippageBps) {
    violatedRules.push("SLIPPAGE_TOO_HIGH");
    reasons.push(
      `Slippage ${req.slippageBps} bps exceeds ceiling ${policy.maxSlippageBps} bps.`
    );
  }

  if (req.currentDrawdownBps > policy.maxDrawdownBps) {
    violatedRules.push("DRAWDOWN_CIRCUIT_TRIPPED");
    reasons.push(
      `Drawdown ${req.currentDrawdownBps} bps breached circuit-breaker ${policy.maxDrawdownBps} bps.`
    );
  }

  let decision: PolicyEvalResult["decision"];
  if (violatedRules.length > 0) {
    decision = "BLOCK";
  } else if (req.amountUsdc >= policy.humanApprovalThresholdUsdc) {
    escalate = true;
    decision = "ESCALATE";
    reasons.push(
      `Amount $${req.amountUsdc.toFixed(2)} meets/exceeds human-approval threshold $${policy.humanApprovalThresholdUsdc.toFixed(2)}.`
    );
  } else {
    decision = "ALLOW";
  }

  const evaluationHash = hashCanonicalPayload({
    policyId: policy.id,
    sessionKey: policy.sessionKey,
    target: normalizedTarget,
    selector: normalizedSelector,
    amountUsdc: req.amountUsdc,
    slippageBps: req.slippageBps,
    currentDrawdownBps: req.currentDrawdownBps,
    decision,
    violatedRules,
    escalate,
  });

  const latencyMs = Math.max(0.1, Number((performance.now() - start).toFixed(3)));

  return {
    decision,
    allowed: decision === "ALLOW",
    violatedRules,
    reasons,
    evaluationHash,
    latencyMs,
  };
}
