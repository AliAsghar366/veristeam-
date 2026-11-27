import type { Tx } from "@/types/api";
import { dayKey, weiToEthNumber } from "@/lib/format";

export function volumeByDay(txs: Tx[]) {
  const m = new Map<string, number>();
  for (const t of txs) {
    if (t.status !== "confirmed" || !["escrow_release", "stream_checkpoint"].includes(t.transaction_type)) continue;
    const k = dayKey(t.created_at);
    m.set(k, (m.get(k) ?? 0) + weiToEthNumber(t.amount));
  }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, eth]) => ({ day, eth }));
}
