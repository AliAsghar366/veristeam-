"use client";
import { useWallet } from "@/hooks/useWallet";
import { Button } from "@/components/ui";
import { shortHash } from "@/lib/utils";
import { toast } from "@/stores/toasts";

export function WalletButton() {
  const w = useWallet();
  if (w.isConnected) {
    return (
      <div className="flex items-center gap-1">
        <span data-testid="wallet-address" className="rounded-xl border border-border bg-surface px-3 py-2 font-mono text-xs">{shortHash(w.address, 4)}</span>
        <Button variant="ghost" onClick={() => w.disconnect()} aria-label="Disconnect wallet">Disconnect</Button>
      </div>
    );
  }
  return (
    <Button variant="secondary" loading={w.connecting} onClick={() => w.connect().catch((e) => toast({ tone: "error", title: "Wallet connection failed", detail: e instanceof Error ? e.message : String(e) }))}>
      {w.hasProvider ? "Connect wallet" : "Install a wallet"}
    </Button>
  );
}
