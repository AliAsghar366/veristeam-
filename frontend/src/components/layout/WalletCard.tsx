"use client";
import { Wallet } from "lucide-react";
import { useWallet } from "@/hooks/useWallet";
import { shortHash } from "@/lib/utils";

/** Sidebar wallet summary (the header button is the interactive control). */
export function WalletCard() {
  const w = useWallet();
  return (
    <div className="glass flex items-center gap-3 px-3.5 py-3">
      <span className="icon-chip"><Wallet className="h-[18px] w-[18px] text-cyan" aria-hidden /></span>
      <div className="min-w-0 text-sm">
        <p className="font-medium">{w.isConnected ? "Wallet connected" : "No wallet connected"}</p>
        <p className="truncate font-mono text-xs text-muted">{w.isConnected ? shortHash(w.address, 4) : "Connect from the top bar"}</p>
      </div>
      {w.isConnected && <span role="img" className="ml-auto h-2 w-2 shrink-0 rounded-full bg-success shadow-[0_0_10px_#10B981]" aria-label="connected" />}
    </div>
  );
}
