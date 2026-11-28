export type AgentKind = "research" | "trading" | "data" | "compute" | "verification" | "buyer" | "generic";
/** What each agent model depicts. Used by the legend and the static fallback so the picture and the text agree. */
export const AGENT_KINDS: Record<AgentKind, { label: string; depicts: string }> = {
  research: { label: "Research", depicts: "magnifying glass" },
  trading: { label: "Trading", depicts: "candlestick chart" },
  data: { label: "Data", depicts: "database stack" },
  compute: { label: "Compute / API", depicts: "processor chip" },
  verification: { label: "Verification", depicts: "shield with a check" },
  buyer: { label: "Buyer / payer", depicts: "coins" },
  generic: { label: "Agent", depicts: "robot head" },
};
export function agentKind(category?: string): AgentKind {
  const c = (category ?? "").toLowerCase();
  if (/research|analy|report|search/.test(c)) return "research";
  if (/trad|financ|market|price|defi/.test(c)) return "trading";
  if (/data|storage|index|oracle/.test(c)) return "data";
  if (/api|exec|compute|infer|gpu/.test(c)) return "compute";
  if (/verif|audit|attest|proof/.test(c)) return "verification";
  if (/buy|pay|consum|client|wallet/.test(c)) return "buyer";
  return "generic";
}
