"use client";
import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { NetBadge } from "@/components/ui/extra";
import { TxLink } from "@/components/payments/TxLink";
import { Amount, DataTable, EmptyState, Input, Modal, Mono, PageHeader, QueryBoundary, Select, StatusBadge } from "@/components/ui";
import { useMeta, useTransactions } from "@/hooks/queries";
import { formatBase } from "@/lib/format";
import { shortHash, timeAgo } from "@/lib/utils";
import type { Tx } from "@/types/api";

function Explorer() {
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [status, setStatus] = useState("");
  const [sel, setSel] = useState<Tx | null>(null);
  const txs = useTransactions();
  const meta = useMeta();
  const filter = (items: Tx[]) => items.filter((t) => (!status || t.status === status) && (!q || [t.transaction_hash, t.transaction_type, t.escrow_id, t.resource_id, t.id].some((f) => f?.toLowerCase().includes(q.toLowerCase()))));
  return (
    <>
      <PageHeader title="Transactions" subtitle="Every blockchain transaction the platform submitted or observed for your resources." />
      <div className="mb-5 flex flex-wrap gap-3">
        <Input aria-label="Search transactions" placeholder="Search hash, type, escrow…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />
        <Select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)} className="max-w-[200px]"><option value="">All states</option>{["submitted", "pending", "confirmed", "failed"].map((s) => <option key={s}>{s}</option>)}</Select>
      </div>
      <QueryBoundary q={txs} isEmpty={(d) => filter(d.items).length === 0} empty={<EmptyState title="No transactions found" />}>
        {(d) => (
          <DataTable label="Transactions" head={["Type", "Hash", "Sender", "Receiver", "Amount", "Network", "Status", "Time"]}>
            {filter(d.items).map((t) => (
              <tr key={t.id} data-testid="tx-row">
                <td className="px-4 py-3"><button className="text-cyan hover:underline" onClick={() => setSel(t)}>{t.transaction_type}</button></td>
                <td className="px-4"><TxLink hash={t.transaction_hash} /></td><td className="px-4"><Mono>{shortHash(t.sender, 4)}</Mono></td><td className="px-4"><Mono>{shortHash(t.receiver, 4)}</Mono></td>
                <td className="px-4">{t.amount ? <Amount value={formatBase(t.amount)} currency={t.token} /> : "—"}</td><td className="px-4"><NetBadge /></td><td className="px-4"><StatusBadge status={t.status} /></td><td className="px-4 text-muted">{timeAgo(t.created_at)}</td>
              </tr>
            ))}
          </DataTable>
        )}
      </QueryBoundary>
      <Modal open={!!sel} onClose={() => setSel(null)} title="Transaction details" wide>
        {sel && (
          <dl className="grid grid-cols-[130px_1fr] gap-3 text-sm" data-testid="tx-detail">
            <dt className="text-muted">Type</dt><dd>{sel.transaction_type}</dd><dt className="text-muted">Status</dt><dd><StatusBadge status={sel.status} /></dd>
            <dt className="text-muted">Hash</dt><dd><Mono>{sel.transaction_hash ?? "—"}</Mono></dd><dt className="text-muted">Block</dt><dd className="font-mono text-xs">{sel.block_number ?? "pending"}</dd>
            <dt className="text-muted">Contract</dt><dd><Mono>{meta.data?.contracts.EscrowManager}</Mono></dd>
            <dt className="text-muted">Escrow</dt><dd>{sel.escrow_id ? <Link className="text-cyan" href={`/escrow/${sel.escrow_id}`}>{sel.escrow_id}</Link> : "—"}</dd>
            <dt className="text-muted">Resource</dt><dd><Mono>{sel.resource_type} {sel.resource_id}</Mono></dd>
            <dt className="text-muted">Sender</dt><dd><Mono>{sel.sender ?? "n/a"}</Mono></dd><dt className="text-muted">Receiver</dt><dd><Mono>{sel.receiver ?? "n/a"}</Mono></dd><dt className="text-muted">Token</dt><dd>{sel.token}</dd><dt className="text-muted">Network</dt><dd><NetBadge /> <span className="font-mono text-xs">chain {sel.chain_id}</span></dd><dt className="text-muted">Settlement</dt><dd>{sel.resource_type === "stream" ? "stream checkpoint" : sel.transaction_type.includes("release") ? "escrow release" : sel.transaction_type}</dd>
            {sel.error && <><dt className="text-muted">Error</dt><dd className="text-danger">{sel.error}</dd></>}
          </dl>
        )}
      </Modal>
    </>
  );
}
export default function TransactionsPage() { return <Suspense><Explorer /></Suspense>; }
