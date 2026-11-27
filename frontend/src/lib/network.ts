import type { Meta } from "@/types/api";

export type NetKind = "simulated" | "testnet" | "mainnet";
const MAINNETS = new Set([1, 8453, 42161, 137, 10]);

/** Simulated, testnet and mainnet activity must never look the same (VS-MASTER-001 section 7). */
export function netKind(meta?: Meta): NetKind {
  if (!meta) return "testnet";
  if (meta.chain_mode === "mock") return "simulated";
  return MAINNETS.has(meta.chain_id) ? "mainnet" : "testnet";
}
export const NET_LABEL: Record<NetKind, string> = { simulated: "Simulated", testnet: "Testnet", mainnet: "Mainnet" };
