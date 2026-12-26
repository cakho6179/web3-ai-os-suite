export function shortAddr(addr: string): string {
  if (addr.length < 12) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function shortHex(hash: string): string {
  if (hash.length < 16) return hash;
  return `${hash.slice(0, 10)}…${hash.slice(-6)}`;
}

export function formatUsdc(value: number, decimals = 2): string {
  return `$${value.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatMicroUsdc(micro: number): string {
  return `${micro.toLocaleString("en-US")} μUSDC`;
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().replace("T", " ").slice(0, 19) + "Z";
}

export function decodeX402HeaderClient(encoded: string): Record<string, unknown> | null {
  try {
    const padded = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + "=".repeat(padLen));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const text = new TextDecoder().decode(bytes);
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function decisionBadgeClass(decision: string): string {
  switch (decision) {
    case "ALLOW":
    case "VERIFIED_RELEASED":
    case "approved":
    case "active":
    case "executed":
      return "badge-emerald";
    case "BLOCK":
    case "BLOCKED_FIREWALL":
    case "rejected":
    case "revoked":
    case "blocked":
      return "badge-crimson";
    case "ESCALATE":
    case "ESCALATED_APPROVAL":
    case "REFUNDED":
    case "LOCKED":
    case "pending":
    case "failed_verification":
    case "escalated":
      return "badge-amber";
    default:
      return "badge-muted";
  }
}
