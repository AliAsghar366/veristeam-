/** Display-only helpers. Financial decisions are never made in the browser. */
export function weiToEthNumber(base: string | null | undefined): number {
  if (!base) return 0;
  try { const v = BigInt(base); return Number(v / 10n ** 12n) / 1e6; } catch { return 0; }
}
export const fmtEth = (n: number) => (n >= 1 ? n.toFixed(3) : n.toPrecision(2)).replace(/\.?0+$/, (m) => (m === "." ? "" : m));
export const dayKey = (iso: string) => iso.slice(5, 10);
export const taskLabel = (s: string) => s.replace(/_/g, " ");

/** Exact base-unit (wei) -> decimal string for display. */
export function formatBase(base: string, decimals = 18): string {
  try {
    const v = BigInt(base), d = 10n ** BigInt(decimals);
    const whole = v / d, frac = (v % d).toString().padStart(decimals, "0").replace(/0+$/, "");
    return frac ? `${whole}.${frac}` : whole.toString();
  } catch { return base; }
}
