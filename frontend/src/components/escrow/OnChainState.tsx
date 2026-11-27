"use client";
import { useReadContract } from "wagmi";
import type { Abi } from "viem";
import { Card, Mono, Skeleton } from "@/components/ui";
import { useMeta } from "@/hooks/queries";
import abi from "@/contracts/abi/EscrowManager.json";
import type { Escrow } from "@/types/api";

const STATUS = ["NONE", "CREATED", "FUNDED", "TASK_IN_PROGRESS", "AWAITING_VERIFICATION", "VERIFIED", "SETTLEMENT_AUTHORIZED", "RELEASED", "REJECTED", "DISPUTED", "RESOLUTION", "REFUNDED", "CANCELLED"];

/** Reads the escrow's state straight from the deployed contract (not from the backend) and compares it with the backend's record. */
export function OnChainState({ escrow }: { escrow: Escrow }) {
  const meta = useMeta();
  const live = meta.data?.chain_mode === "web3" && meta.data.contracts_configured;
  const q = useReadContract({ address: escrow.contract_address as `0x${string}`, abi: abi as Abi, functionName: "escrowInfo", args: [escrow.onchain_id as `0x${string}`], chainId: escrow.chain_id, query: { enabled: live, refetchInterval: 8000 } });
  if (!live) return null;
  const r = q.data as readonly [string, string, bigint, bigint, bigint, bigint, number, boolean] | undefined;
  const status = r ? STATUS[Number(r[6])] : undefined;
  const same = r && status === escrow.status && r[2].toString() === escrow.deposit_amount_base_units;
  return (
    <Card data-testid="onchain-state">
      <h3 className="mb-2 font-display text-sm font-semibold">Read directly from the contract</h3>
      {q.isLoading ? <Skeleton className="h-16" /> : q.isError || !r ? <p className="text-sm text-muted">Could not read the contract right now (RPC unavailable or escrow not on-chain yet).</p> : (
        <dl className="grid grid-cols-[110px_1fr] gap-2 text-xs">
          <dt className="text-muted">On-chain status</dt><dd className="font-mono" data-testid="onchain-status">{status}</dd>
          <dt className="text-muted">Amount (base units)</dt><dd className="font-mono">{r[2].toString()}</dd>
          <dt className="text-muted">Released / refunded</dt><dd className="font-mono">{r[3].toString()} / {r[4].toString()}</dd>
          <dt className="text-muted">Payer / provider</dt><dd><Mono>{r[0]}</Mono><br /><Mono>{r[1]}</Mono></dd>
          <dt className="text-muted">Backend agrees</dt><dd className={same ? "text-success" : "text-warning"}>{same ? "yes" : "not yet: the backend applies confirmed events, give it a moment or reload"}</dd>
        </dl>
      )}
    </Card>
  );
}
