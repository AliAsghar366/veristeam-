"use client";
import { useMeta } from "@/hooks/queries";
import { Mono } from "@/components/ui";
import { shortHash } from "@/lib/utils";

export function TxLink({ hash }: { hash: string | null }) {
  const meta = useMeta();
  if (!hash) return <span className="text-muted">—</span>;
  const simulated = meta.data?.chain_mode === "mock";
  const base = meta.data?.explorer_tx_url;
  if (simulated || !base) return <Mono title="Simulated chain: no public explorer">{shortHash(hash, 6)}</Mono>;
  return <a className="text-cyan hover:underline" target="_blank" rel="noopener noreferrer" href={`${base}${hash}`}><Mono>{shortHash(hash, 6)}</Mono></a>;
}
