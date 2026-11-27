"use client";
import type { ReactNode } from "react";
import { useMeta } from "@/hooks/queries";
import { NET_LABEL, netKind, type NetKind } from "@/lib/network";
import { cn } from "@/lib/utils";
import { QueryBoundary } from "@/components/ui";
import { useAudit } from "@/hooks/queries";
import { timeAgo } from "@/lib/utils";

const TONE: Record<NetKind, string> = { simulated: "border-warning/60 text-warning", testnet: "border-cyan/60 text-cyan", mainnet: "border-success/60 text-success" };

/** Distinguishes simulated, testnet and mainnet activity at a glance. */
export function NetBadge({ kind }: { kind?: NetKind }) {
  const meta = useMeta();
  const k = kind ?? netKind(meta.data);
  return <span data-testid="net-badge" className={cn("inline-block rounded-full border bg-white/[.04] px-2 py-0.5 text-[11px] font-semibold", TONE[k])}>{NET_LABEL[k]}</span>;
}

export function AuditTrail({ type, id, title = "Audit trail" }: { type: string; id: string; title?: ReactNode }) {
  const audit = useAudit(type, id);
  return (
    <div data-testid="audit-trail">
      <h3 className="mb-3 font-display text-sm font-semibold">{title}</h3>
      <QueryBoundary q={audit} isEmpty={(d) => d.items.length === 0} empty={<p className="text-sm text-muted">No recorded events yet.</p>}>
        {(d) => (
          <ol className="grid gap-2 border-l border-white/10 pl-4">
            {d.items.map((a) => (
              <li key={a.id} className="relative text-sm">
                <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-cyan" aria-hidden />
                <p className="font-mono text-xs">{a.action}</p>
                <p className="text-xs text-muted">{timeAgo(a.created_at)} / {a.actor_id ? `actor ${a.actor_id.slice(0, 10)}` : "system"}</p>
              </li>
            ))}
          </ol>
        )}
      </QueryBoundary>
    </div>
  );
}
