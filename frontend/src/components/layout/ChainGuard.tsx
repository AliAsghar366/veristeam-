"use client";
import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import { useAccount, useSwitchChain } from "wagmi";
import { Button } from "@/components/ui";
import { appChain } from "@/lib/chain";
import { useMeta } from "@/hooks/queries";
import { isUserRejection } from "@/hooks/useWalletTx";

/** Detects the wallet's active chain and offers to switch (or add) the configured network. Shown only for a connected wallet on the wrong chain. */
export function ChainGuard() {
  const { isConnected, chainId } = useAccount();
  const { switchChainAsync, isPending } = useSwitchChain();
  const meta = useMeta();
  const [error, setError] = useState<string | null>(null);
  const target = meta.data?.chain_id ?? appChain.id;
  const name = meta.data?.chain_name.replace(" (simulated)", "") ?? appChain.name;
  if (!isConnected || chainId === target) return null;
  return (
    <div role="alert" data-testid="wrong-network" className="glass mx-3 mt-3 flex flex-wrap items-center justify-between gap-3 border-warning/60 px-4 py-3 text-sm lg:mx-0">
      <span className="flex items-center gap-2"><TriangleAlert className="h-4 w-4 text-warning" aria-hidden />
        Your wallet is on chain <span className="font-mono">{chainId}</span>. VeriStream uses <b>{name}</b> (chain <span className="font-mono">{target}</span>). Transactions are blocked until you switch.</span>
      <span className="flex items-center gap-3">
        {error && <span className="text-xs text-danger">{error}</span>}
        <Button loading={isPending} onClick={async () => { setError(null); try { await switchChainAsync({ chainId: target }); } catch (e) { setError(isUserRejection(e) ? "Switch rejected in wallet." : "Could not switch network."); } }}>Switch to {name}</Button>
      </span>
    </div>
  );
}
