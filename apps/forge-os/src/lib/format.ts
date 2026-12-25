export function formatUsd(value: number, decimals = 2): string {
  return `$${value.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatEur(value: number, decimals = 2): string {
  return `€${value.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatSigned(value: number, prefix = "", suffix = "", decimals = 2): string {
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  return `${sign}${prefix}${Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}${suffix}`;
}

export function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-US", {
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function riskBadgeClass(band: "low" | "moderate" | "high" | "critical"): string {
  if (band === "critical") return "crimson";
  if (band === "high") return "amber";
  if (band === "moderate") return "slate";
  return "emerald";
}

export function severityBadgeClass(severity: string): string {
  if (severity === "critical") return "crimson";
  if (severity === "high") return "amber";
  if (severity === "medium") return "slate";
  return "emerald";
}
