"use client";
import Link from "next/link";
import { Amount, Card, DataTable, EmptyState, Mono, PageHeader, QueryBoundary, StatusBadge } from "@/components/ui";
import { useEscrows } from "@/hooks/queries";
import { shortHash } from "@/lib/utils";

export default function EscrowPage() {
  const escrows = useEscrows();
  return (
    <>
      <PageHeader title="Escrow" subtitle="Funds held by the escrow contract until verified work authorizes settlement." />
      <QueryBoundary q={escrows} isEmpty={(d) => d.items.length === 0} empty={<EmptyState title="No escrows yet" hint="An escrow is created once a provider accepts a task." />}>
        {(d) => {
          const sum = (f: (e: (typeof d.items)[number]) => number) => d.items.reduce((a, e) => a + f(e), 0);
          const live = d.items.filter((e) => !["CREATED", "RELEASED", "REFUNDED", "RESOLUTION"].includes(e.status));
          const pending = d.items.filter((e) => e.status === "AWAITING_VERIFICATION").length;
          return (
            <>
              <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
                <Card className="panel"><p className="text-xs text-muted">Active contracts</p><p className="num mt-2 text-2xl font-bold" data-testid="active-contracts">{live.length}</p></Card>
                <Card className="panel"><p className="text-xs text-muted">Pending verification</p><p className="num mt-2 text-2xl font-bold text-warning">{pending}</p></Card>
                <Card className="panel"><p className="text-xs text-muted">Released</p><p className="num mt-2 text-2xl font-bold text-success">{sum((e) => Number(e.released_amount)).toString()} <span className="text-sm text-muted">ETH</span></p></Card>
                <Card className="panel"><p className="text-xs text-muted">Refunded</p><p className="num mt-2 text-2xl font-bold text-warning">{sum((e) => Number(e.refunded_amount)).toString()} <span className="text-sm text-muted">ETH</span></p></Card>
              </div>
              <DataTable label="Escrows" head={["Escrow", "Payer", "Payee", "Deposit", "Released", "Refunded", "Status"]}>
                {d.items.map((e) => (
                  <tr key={e.id} data-testid="escrow-row">
                    <td className="px-4 py-3"><Link href={`/escrow/${e.id}`} className="text-cyan hover:underline"><Mono>{e.id.slice(0, 14)}…</Mono></Link></td>
                    <td className="px-4"><Mono>{shortHash(e.payer_wallet, 4)}</Mono></td><td className="px-4"><Mono>{shortHash(e.provider_wallet, 4)}</Mono></td>
                    <td className="px-4"><Amount value={e.deposit_amount} currency={e.currency} /></td><td className="px-4"><Amount value={e.released_amount} currency="" /></td><td className="px-4"><Amount value={e.refunded_amount} currency="" /></td>
                    <td className="px-4"><StatusBadge status={e.status} /></td>
                  </tr>
                ))}
              </DataTable>
            </>
          );
        }}
      </QueryBoundary>
    </>
  );
}
