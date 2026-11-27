"use client";
import Link from "next/link";
import { useState } from "react";
import { ApiKeyReveal } from "@/components/agents/ApiKeyReveal";
import { RegisterAgent } from "@/components/agents/RegisterAgent";
import { Button, DataTable, EmptyState, Input, Mono, PageHeader, QueryBoundary, Select, StatusBadge } from "@/components/ui";
import { useMyAgents, useTasks } from "@/hooks/queries";
import { shortHash, timeAgo } from "@/lib/utils";
import type { Agent } from "@/types/api";

export default function AgentsPage() {
  const agents = useMyAgents();
  const tasks = useTasks();
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<Agent | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const stats = (id: string) => {
    const t = (tasks.data?.items ?? []).filter((x) => x.payer_agent_id === id || x.provider_agent_id === id);
    const delivered = t.filter((x) => x.provider_agent_id === id && ["settled", "resolved", "rejected", "disputed", "refunded"].includes(x.status));
    const ok = delivered.filter((x) => ["settled", "resolved"].includes(x.status)).length;
    return { count: t.length, last: t.map((x) => x.created_at).sort().at(-1), perf: delivered.length ? `${Math.round((ok / delivered.length) * 100)}% (${ok}/${delivered.length})` : "n/a" };
  };
  const match = (a: Agent) => (!status || a.status === status) && (!q || [a.name, a.id, a.wallet_address, a.category].some((f) => f.toLowerCase().includes(q.toLowerCase())));
  return (
    <>
      <PageHeader title="Agents" subtitle="Identities you control. A wallet must be verified by signature before an agent can be registered." actions={<Button onClick={() => setOpen(true)}>Register agent</Button>} />
      <div className="mb-5 flex flex-wrap gap-3">
        <Input aria-label="Search agents" placeholder="Search by name, ID, wallet or category" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />
        <Select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)} className="max-w-[180px]"><option value="">All statuses</option>{["active", "pending", "suspended", "inactive"].map((x) => <option key={x}>{x}</option>)}</Select>
      </div>
      <QueryBoundary q={agents} isEmpty={(d) => d.items.length === 0} empty={<EmptyState title="No agents yet" hint="Register your first agent to start requesting or providing services." action={<Button onClick={() => setOpen(true)}>Register agent</Button>} />}>
        {(d) => (
          <DataTable label="Your agents" head={["Name", "ID", "Wallet", "Type", "Status", "Performance", "Transactions", "Last activity"]}>
            {d.items.filter(match).map((a) => { const s = stats(a.id); return (
              <tr key={a.id}>
                <td className="px-4 py-3"><Link className="font-medium text-cyan hover:underline" href={`/agents/${a.id}`}>{a.name}</Link></td>
                <td className="px-4"><Mono>{a.id.slice(0, 14)}…</Mono></td><td className="px-4"><Mono>{shortHash(a.wallet_address, 4)}</Mono></td>
                <td className="px-4">{a.category}</td><td className="px-4"><StatusBadge status={a.status} /></td>
                <td className="num px-4 text-muted" title="Share of delivered tasks that were verified and paid">{s.perf}</td><td className="num px-4">{s.count}</td><td className="px-4 text-muted">{timeAgo(s.last)}</td>
              </tr>); })}
          </DataTable>
        )}
      </QueryBoundary>
      <RegisterAgent open={open} onClose={() => setOpen(false)} onCreated={(a) => { setOpen(false); setCreated(a); }} />
      <ApiKeyReveal apiKey={created?.api_key ?? null} agentName={created?.name ?? ""} onClose={() => setCreated(null)} />
    </>
  );
}
