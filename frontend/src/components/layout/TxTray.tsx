"use client";
import { CheckCircle2, CircleAlert, Hourglass, Loader2, X, XCircle } from "lucide-react";
import { txTracker, type TxState } from "@/stores/txTracker";
import { useMeta } from "@/hooks/queries";
import { shortHash } from "@/lib/utils";
import { EXPLORER_URL } from "@/lib/chain";

const LABEL: Record<TxState, string> = { awaiting_wallet: "Waiting for wallet", pending: "Pending", confirmed: "Confirmed", reverted: "Reverted", rejected: "Rejected in wallet", failed: "Failed" };

/** Live status of wallet transactions: hash, explorer link, and an honest state (pending until a successful receipt). */
export function TxTray() {
  const items = txTracker.useItems();
  const meta = useMeta();
  const base = meta.data?.explorer_url ?? EXPLORER_URL;
  if (items.length === 0) return null;
  return (
    <div aria-live="polite" data-testid="tx-tray" className="fixed bottom-4 left-4 z-[55] grid w-[min(92vw,360px)] gap-2">
      {items.slice(0, 3).map((t) => (
        <div key={t.id} data-testid="tx-tray-item" data-state={t.state} className="glass glass-strong flex items-start gap-3 px-4 py-3 text-sm">
          {t.state === "confirmed" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden /> : t.state === "reverted" || t.state === "failed" ? <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden /> : t.state === "rejected" ? <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden /> : t.state === "pending" ? <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-cyan" aria-hidden /> : <Hourglass className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden />}
          <div className="min-w-0 flex-1">
            <p className="font-medium">{t.label}</p>
            <p className="text-xs text-muted">{LABEL[t.state]}{t.error ? `: ${t.error}` : ""}</p>
            {t.hash && <a className="font-mono text-xs text-cyan hover:underline" target="_blank" rel="noopener noreferrer" href={`${base}/tx/${t.hash}`}>{shortHash(t.hash, 8)}</a>}
          </div>
          <button aria-label="Dismiss transaction" onClick={() => txTracker.dismiss(t.id)} className="text-muted hover:text-fg"><X className="h-4 w-4" aria-hidden /></button>
        </div>
      ))}
    </div>
  );
}
