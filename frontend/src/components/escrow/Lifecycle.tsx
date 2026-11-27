import { cn } from "@/lib/utils";
import type { EscrowStatus } from "@/types/api";

const ORDER: EscrowStatus[] = ["CREATED", "FUNDED", "TASK_IN_PROGRESS", "AWAITING_VERIFICATION", "VERIFIED", "SETTLEMENT_AUTHORIZED", "RELEASED"];
const ALT: Partial<Record<EscrowStatus, string>> = { REJECTED: "Verification rejected", DISPUTED: "Dispute open", RESOLUTION: "Dispute resolved", REFUNDED: "Refunded", CANCELLED: "Cancelled before funding" };

export function Lifecycle({ status }: { status: EscrowStatus }) {
  const idx = ORDER.indexOf(status);
  return (
    <div>
      <ol className="grid gap-3" aria-label="Escrow lifecycle">
        {ORDER.map((s, i) => {
          const state = idx === -1 ? (status === "CANCELLED" ? "todo" : i <= 3 ? "done" : "todo") : i < idx || status === "RELEASED" ? "done" : i === idx ? "current" : "todo";
          return (
            <li key={s} aria-current={state === "current" ? "step" : undefined} className="flex items-center gap-3 text-sm">
              <span className={cn("h-5 w-5 shrink-0 rounded-full border-2", state === "done" && "border-success bg-success", state === "current" && "border-cyan bg-cyan/30", state === "todo" && "border-border")} />
              <span className={cn("font-mono text-xs", state === "current" ? "text-cyan" : state === "done" ? "text-fg" : "text-muted")}>{s}</span>
            </li>
          );
        })}
      </ol>
      {ALT[status] && <p className="mt-4 rounded-xl border border-warning/50 px-3 py-2 text-sm text-warning" data-testid="alt-state">{ALT[status]} ({status})</p>}
    </div>
  );
}
