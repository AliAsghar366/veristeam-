"use client";
import { use, useState } from "react";
import { Lifecycle } from "@/components/escrow/Lifecycle";
import { TxLink } from "@/components/payments/TxLink";
import { Amount, Button, Card, Field, Input, Modal, Mono, PageHeader, QueryBoundary, StatusBadge, Textarea } from "@/components/ui";
import { useEscrow, useMyAgents, useTransactions } from "@/hooks/queries";
import { useAction } from "@/hooks/useAction";
import { useFundEscrow } from "@/hooks/useWallet";
import { escrowService, taskService } from "@/services";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/stores/session";
import { EXPLORER_ADDR } from "@/lib/env";

export default function EscrowDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const escrow = useEscrow(id);
  const txs = useTransactions(id);
  const agents = useMyAgents();
  const { user } = useSession();
  const task = useQuery({ queryKey: ["tasks", escrow.data?.task_id], queryFn: () => taskService.get(escrow.data!.task_id), enabled: !!escrow.data });
  const fund = useFundEscrow();
  const [dispute, setDispute] = useState(false);
  const [reason, setReason] = useState("");
  const [resolve, setResolve] = useState(false);
  const [share, setShare] = useState("");

  const doFund = useAction(() => fund(escrow.data!), { success: "Funding submitted" });
  const release = useAction(() => escrowService.release(id), { success: "Release requested" });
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
            <PageHeader title={e.id} subtitle={`Task ${e.task_id}`} actions={<StatusBadge status={e.status} />} />
            <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
              {[["Deposit", e.deposit_amount], ["Released", e.released_amount], ["Refunded", e.refunded_amount]].map(([l, v]) => <Card key={l} className="panel"><p className="text-xs text-muted">{l}</p><p className="num mt-2 text-xl font-bold"><Amount value={v} currency={e.currency} /></p></Card>)}
              <Card className="panel"><p className="text-xs text-muted">Mode</p><p className="mt-2 text-xl font-bold">{e.payment_mode}</p></Card>
            </div>
            <div className="mb-5 flex flex-wrap gap-3" data-testid="escrow-actions">
              {payer && e.status === "CREATED" && <Button loading={doFund.isPending} onClick={() => doFund.mutate()}>Fund escrow</Button>}
              {payer && (e.status === "SETTLEMENT_AUTHORIZED" || (e.status === "AWAITING_VERIFICATION" && t && !t.verification_required)) && <Button loading={release.isPending} onClick={() => release.mutate()}>{e.status === "AWAITING_VERIFICATION" ? "Approve & release" : "Release payment"}</Button>}
              {payer && ["FUNDED", "TASK_IN_PROGRESS", "AWAITING_VERIFICATION", "REJECTED"].includes(e.status) && <Button variant="secondary" loading={refund.isPending} onClick={() => refund.mutate()}>Request refund</Button>}
              {(payer || provider) && ["TASK_IN_PROGRESS", "AWAITING_VERIFICATION", "REJECTED"].includes(e.status) && <Button variant="danger" onClick={() => setDispute(true)}>Open dispute</Button>}
              {admin && e.status === "DISPUTED" && <Button variant="secondary" onClick={() => setResolve(true)}>Resolve dispute</Button>}
            </div>
            <div className="grid gap-5 lg:grid-cols-[1fr_1.3fr]">
              <Card className="panel"><h2 className="mb-4 font-semibold">Lifecycle</h2><Lifecycle status={e.status} /></Card>
              <div className="grid gap-5">
                <Card className="panel"><h2 className="mb-3 font-semibold">Parties &amp; contract</h2>
                  <dl className="grid grid-cols-[100px_1fr] gap-3 text-sm">
                    <dt className="text-muted">Payer</dt><dd><Mono>{e.payer_wallet}</Mono></dd><dt className="text-muted">Provider</dt><dd><Mono>{e.provider_wallet}</Mono></dd>
                    <dt className="text-muted">Contract</dt><dd><a className="text-cyan" target="_blank" rel="noopener noreferrer" href={`${EXPLORER_ADDR}${e.contract_address}`}><Mono>{e.contract_address}</Mono></a></dd>
                    <dt className="text-muted">Chain</dt><dd className="font-mono text-xs">{e.chain_id}</dd><dt className="text-muted">Deadline</dt><dd className="text-sm">{e.deadline}</dd>
                  </dl></Card>
                <Card className="panel"><h2 className="mb-3 font-semibold">Transactions &amp; settlement history</h2>
                  <p className="mb-3 text-xs text-muted">Submitted ≠ confirmed. Balances change only after on-chain confirmation.</p>
                  <ul className="grid gap-2">{(txs.data?.items ?? []).map((x) => (
                    <li key={x.id} className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2 text-xs" data-testid="escrow-tx">
                      <span>{x.transaction_type}<br /><TxLink hash={x.transaction_hash} /></span><StatusBadge status={x.status} /></li>))}
                    {txs.data?.items.length === 0 && <li className="text-sm text-muted">No transactions yet.</li>}</ul></Card>
              </div>
            </div>
            <Modal open={dispute} onClose={() => setDispute(false)} title="Open dispute">
              <Field id="reason" label="Reason (min. 5 characters)"><Textarea id="reason" rows={4} value={reason} onChange={(ev) => setReason(ev.target.value)} /></Field>
              <Button className="mt-4" variant="danger" loading={openDispute.isPending} disabled={reason.trim().length < 5} onClick={() => openDispute.mutate()}>Open dispute</Button>
            </Modal>
            <Modal open={resolve} onClose={() => setResolve(false)} title="Resolve dispute">
              <Field id="share" label="Amount paid to provider (ETH)" hint="The remainder returns to the payer."><Input id="share" inputMode="decimal" value={share} onChange={(ev) => setShare(ev.target.value)} /></Field>
              <Button className="mt-4" loading={doResolve.isPending} onClick={() => doResolve.mutate()}>Resolve</Button>
            </Modal>
          </>
        );
      }}
    </QueryBoundary>
  );
}
