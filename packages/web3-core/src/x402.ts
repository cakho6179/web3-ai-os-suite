import type {
  ComputedSplitPayout,
  PayoutSplitSpec,
  X402PaymentHeader,
} from "./types.js";

function toBase64Url(input: string): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(input, "utf8").toString("base64url");
  }
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(input: string): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(input, "base64url").toString("utf8");
  }
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + "=".repeat(padLen));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function buildX402Header(payload: X402PaymentHeader): string {
  return toBase64Url(JSON.stringify(payload));
}

export function parseX402Header(encoded: string): X402PaymentHeader {
  const raw = JSON.parse(fromBase64Url(encoded)) as Partial<X402PaymentHeader>;
  if (
    raw.version !== "x402-v2-conditional" ||
    typeof raw.escrowId !== "string" ||
    typeof raw.amountMicroUsdc !== "number" ||
    raw.asset !== "USDC" ||
    typeof raw.deliverableSpecHash !== "string"
  ) {
    throw new Error("Invalid x402 conditional payment header payload");
  }
  return raw as X402PaymentHeader;
}

/**
 * Exact integer micro-USDC multi-hop payout splitter.
 * Enforces sum(bps) === 10_000 and guarantees sum(payouts) === totalAmountMicroUsdc.
 */
export function computeExactSplitPayouts(
  totalAmountMicroUsdc: number,
  splits: PayoutSplitSpec[]
): ComputedSplitPayout[] {
  if (!Number.isInteger(totalAmountMicroUsdc) || totalAmountMicroUsdc <= 0) {
    throw new Error("totalAmountMicroUsdc must be a positive integer");
  }
  if (splits.length === 0) {
    throw new Error("At least one payout split recipient is required");
  }

  let totalBps = 0;
  for (const split of splits) {
    if (!Number.isInteger(split.bps) || split.bps <= 0) {
      throw new Error(`Invalid split bps for agent ${split.agentId}: ${split.bps}`);
    }
    totalBps += split.bps;
  }
  if (totalBps !== 10_000) {
    throw new Error(`Split basis points must sum to 10000, received ${totalBps}`);
  }

  let allocated = 0;
  const payouts: ComputedSplitPayout[] = splits.map((split) => {
    const share = Math.floor((totalAmountMicroUsdc * split.bps) / 10_000);
    allocated += share;
    return {
      ...split,
      amountMicroUsdc: share,
      amountUsdc: Number((share / 1_000_000).toFixed(6)),
    };
  });

  const remainder = totalAmountMicroUsdc - allocated;
  if (remainder > 0 && payouts[0]) {
    payouts[0].amountMicroUsdc += remainder;
    payouts[0].amountUsdc = Number((payouts[0].amountMicroUsdc / 1_000_000).toFixed(6));
  }

  return payouts;
}
