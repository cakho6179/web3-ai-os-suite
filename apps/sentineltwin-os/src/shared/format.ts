export function formatUsd(amount: number, compact = false): string {
  if (compact) {
    const abs = Math.abs(amount);
    if (abs >= 1_000_000) {
      return `${amount < 0 ? "-" : ""}$${(abs / 1_000_000).toFixed(2)}M`;
    }
    if (abs >= 1_000) {
      return `${amount < 0 ? "-" : ""}$${(abs / 1_000).toFixed(1)}K`;
    }
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatBps(bps: number): string {
  return `${(bps / 100).toFixed(2)}%`;
}

export function shortAddr(addr: string): string {
  if (addr.length < 12) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function shortHex(hex: string): string {
  if (hex.length < 16) return hex;
  return `${hex.slice(0, 10)}…${hex.slice(-6)}`;
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().replace("T", " ").slice(11, 19) + " UTC";
}

export function statusColorVar(status: string): string {
  switch (status) {
    case "NOMINAL":
    case "IMMUNIZED":
    case "APPROVED":
    case "BLOCKED_BY_FIREWALL":
    case "EXECUTED":
      return "var(--emerald)";
    case "AT_RISK":
    case "RATE_LIMITED":
    case "THROTTLED":
    case "PENDING":
    case "SHADOW":
    case "RATE_LIMIT":
      return "var(--amber)";
    case "BREACHED":
    case "EXPLOITED":
    case "BLOCKED":
    case "REVERT":
      return "var(--red)";
    case "HARD_REVERT":
      return "var(--emerald)";
    default:
      return "var(--steel)";
  }
}
