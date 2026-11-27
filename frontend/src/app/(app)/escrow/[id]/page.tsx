"use client";
import { use, useState } from "react";
import { OnChainState } from "@/components/escrow/OnChainState";
import { StatusVisual } from "@/components/3d/StatusVisual";
import { AuditTrail, NetBadge } from "@/components/ui/extra";
import { Lifecycle } from "@/components/escrow/Lifecycle";
import { TxLink } from "@/components/payments/TxLink";
import { Amount, Button, Card, Field, Input, Modal, Mono, PageHeader, QueryBoundary, StatusBadge, Textarea } from "@/components/ui";
import { useEscrow, useMeta, useMyAgents, useTransactions } from "@/hooks/queries";
import { useAction } from "@/hooks/useAction";
import { useFundEscrow } from "@/hooks/useWallet";
import { escrowService, taskService } from "@/services";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/stores/session";

const VAULT: Record<string, { tone: "neutral" | "pending" | "good" | "bad" | "info" | "special"; locked: boolean; held: boolean; label: string }> = {
  CREATED: { tone: "neutral", locked: false, held: false, label: "awaiting deposit" },
  FUNDED: { tone: "info", locked: true, held: true, label: "funds locked" },
  TASK_IN_PROGRESS: { tone: "info", locked: true, held: true, label: "funds locked, work in progress" },
  AWAITING_VERIFICATION: { tone: "pending", locked: true, held: true, label: "funds locked, awaiting verification" },
  VERIFIED: { tone: "good", locked: true, held: true, label: "verified, settlement pending" },
  SETTLEMENT_AUTHORIZED: { tone: "good", locked: false, held: true, label: "release authorized" },
  RELEASED: { tone: "good", locked: false, held: false, label: "released to provider" },
  REJECTED: { tone: "bad", locked: true, held: true, label: "rejected, funds still locked" },
  DISPUTED: { tone: "bad", locked: true, held: true, label: "disputed, funds frozen" },
  RESOLUTION: { tone: "special", locked: false, held: false, label: "dispute resolved" },
  REFUNDED: { tone: "pending", locked: false, held: false, label: "refunded to payer" },
  CANCELLED: { tone: "neutral", locked: false, held: false, label: "cancelled, nothing was held" },
};

export default function EscrowDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const escrow = useEscrow(id);
  const txs = useTransactions(id);
  const agents = useMyAgents();
  const { user } = useSession();
  const task = useQuery({ queryKey: ["tasks", escrow.data?.task_id], queryFn: () => taskService.get(escrow.data!.task_id), enabled: !!escrow.data });
  const fund = useFundEscrow();
  const meta = useMeta();
  const [dispute, setDispute] = useState(false);
  const [reason, setReason] = useState("");
  const [resolve, setResolve] = useState(false);
  const [share, setShare] = useState("");

  const doFund = useAction(() => fund(escrow.data!), { success: "Funding submitted" });
  const release = useAction(() => escrowService.release(id), { success: "Release requested" });
  const cancel = useAction(() => escrowService.cancel(id), { success: "Escrow cancelled" });
  const refund = useAction(() => escrowService.refund(id), { success: "Refund requested" });
  const openDispute = useAction(() => escrowService.dispute(id, reason), { success: "Dispute opened", onSuccess: () => setDispute(false) });
  const doResolve = useAction(() => escrowService.resolve(id, share), { success: "Dispute resolved", onSuccess: () => setResolve(false) });

  return (
    <QueryBoundary q={escrow}>
      {(e) => {
        const mineIds = new Set((agents.data?.items ?? []).map((a) => a.id));
        const t = task.data;
        const payer = !!t && mineIds.has(t.payer_agent_id), provider = !!t && mineIds.has(t.provider_agent_id);
        const admin = user?.role === "admin";
        return (
          <>
            <PageHeader title={e.id} subtitle={`Task ${e.task_id}`} actions={<><NetBadge /><StatusBadge status={e.status} /></>} />
            <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
              {[["Deposit", e.deposit_amount], ["Released", e.released_amount], ["Refunded", e.refunded_amount]].map(([l, v]) => <Card key={l} className="panel"><p className="text-xs text-muted">{l}</p><p className="num mt-2 text-xl font-bold"><Amount value={v} currency={e.currency} /></p></Card>)}
              <Card><p className="text-xs text-muted">Mode</p><p className="mt-2 text-xl font-bold">{e.payment_mode}</p></Card>
            </div>
            <div className="mb-5 flex flex-wrap gap-3" data-testid="escrow-actions">
              {payer && e.status === "CREATED" && <Button loading={doFund.isPending} onClick={() => doFund.mutate()}>Fund escrow</Button>}
              {payer && (e.status === "SETTLEMENT_AUTHORIZED" || (e.status === "AWAITING_VERIFICATION" && t && !t.verification_required)) && <Button loading={release.isPending} onClick={() => release.mutate()}>{e.status === "AWAITING_VERIFICATION" ? "Approve & release" : "Release payment"}</Button>}
              {payer && e.status === "CREATED" && <Button variant="secondary" loading={cancel.isPending} onClick={() => cancel.mutate()}>Cancel escrow</Button>}
              {payer && ["FUNDED", "TASK_IN_PROGRESS", "AWAITING_VERIFICATION", "REJECTED"].includes(e.status) && <Button variant="secondary" loading={refund.isPending} onClick={() => refund.mutate()}>Request refund</Button>}
              {(payer || provider) && ["TASK_IN_PROGRESS", "AWAITING_VERIFICATION", "REJECTED"].includes(e.status) && <Button variant="danger" onClick={() => setDispute(true)}>Open dispute</Button>}
              {admin && e.status === "DISPUTED" && <Button variant="secondary" onClick={() => setResolve(true)}>Resolve dispute</Button>}
            </div>

            <div className="mb-5 grid gap-5 lg:grid-cols-[260px_1fr]">
              <Card><StatusVisual variant="vault" tone={VAULT[e.status].tone} locked={VAULT[e.status].locked} held={VAULT[e.status].held} label={VAULT[e.status].label} /></Card>
              <div className="grid gap-5"><OnChainState escrow={e} /><Card><AuditTrail type="escrow" id={e.id} title="Audit trail" /></Card></div>
            </div>
            <div className="grid gap-5 lg:grid-cols-[1fr_1.3fr]">
              <Card><h2 className="mb-4 font-semibold">Lifecycle</h2><Lifecycle status={e.status} /></Card>
              <div className="grid gap-5">
                <Card><h2 className="mb-3 font-semibold">Parties &amp; contract</h2>
                  <dl className="grid grid-cols-[100px_1fr] gap-3 text-sm">
                    <dt className="text-muted">Payer</dt><dd><Mono>{e.payer_wallet}</Mono></dd><dt className="text-muted">Provider</dt><dd><Mono>{e.provider_wallet}</Mono></dd>
                    <dt className="text-muted">Contract</dt><dd><a className="text-cyan" target="_blank" rel="noopener noreferrer" href={`${meta.data?.explorer_address_url ?? ""}${e.contract_address}`}><Mono>{e.contract_address}</Mono></a></dd>
                    <dt className="text-muted">Chain</dt><dd className="font-mono text-xs">{e.chain_id}</dd><dt className="text-muted">Deadline</dt><dd className="text-sm">{e.deadline}</dd>
                  </dl></Card>
                <Card><h2 className="mb-3 font-semibold">Transactions &amp; settlement history</h2>
                  <p className="mb-3 text-xs text-muted">Submitted is not the same as confirmed. Balances change only after on-chain confirmation.</p>
                  <ul className="grid gap-2">{(txs.data?.items ?? []).map((x) => (
                    <li key={x.id} className="flex items-center justify-between gap-3 glass-input rounded-xl px-3 py-2 text-xs" data-testid="escrow-tx">
                      <span>{x.transaction_type}<br /><TxLink hash={x.transaction_hash} /></span><StatusBadge status={x.status} /></li>))}
                    {txs.data?.items.length === 0 && <li className="text-sm text-muted">No transactions yet.</li>}</ul></Card>
              </div>
            </div>
            <Modal open={dispute} onClose={() => setDispute(false)} title="Open dispute">
              <Field id="reason" label="Reason (min. 5 characters)"><Textarea id="reason" rows={4} value={reason} onChange={(ev) => setReason(ev.target.value)} /></Field>
              <Button className="mt-4" variant="danger" loading={openDispute.isPending} disabled={reason.trim().length < 5} onClick={() => openDispute.mutate()}>Open dispute</Button>
            </Modal>
            <Modal open={resolve} onClose={() => setResolve(false)} title="Resolve dispute">
              <Field id="share" label={`Amount paid to provider (${escrow.data?.currency ?? "AVAX"})`} hint="The remainder returns to the payer."><Input id="share" inputMode="decimal" value={share} onChange={(ev) => setShare(ev.target.value)} /></Field>
              <Button className="mt-4" loading={doResolve.isPending} onClick={() => doResolve.mutate()}>Resolve</Button>
            </Modal>
          </>
        );
      }}
    </QueryBoundary>
  );
}
