"use client";
import Link from "next/link";
import { useState } from "react";
import { ApiKeyReveal } from "@/components/agents/ApiKeyReveal";
import { RegisterAgent } from "@/components/agents/RegisterAgent";
import { Button, DataTable, EmptyState, Mono, PageHeader, QueryBoundary, StatusBadge } from "@/components/ui";
import { useMyAgents, useTasks } from "@/hooks/queries";
import { shortHash, timeAgo } from "@/lib/utils";
import type { Agent } from "@/types/api";

export default function AgentsPage() {
  const agents = useMyAgents();
  const tasks = useTasks();
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<Agent | null>(null);
  const stats = (id: string) => {
    const t = (tasks.data?.items ?? []).filter((x) => x.payer_agent_id === id || x.provider_agent_id === id);
    return { count: t.length, last: t.map((x) => x.created_at).sort().at(-1) };
  };
  return (
    <>
      <PageHeader title="Agents" subtitle="Identities you control. A wallet must be verified by signature before an agent can be registered." actions={<Button onClick={() => setOpen(true)}>Register agent</Button>} />
      <QueryBoundary q={agents} isEmpty={(d) => d.items.length === 0} empty={<EmptyState title="No agents yet" hint="Register your first agent to start requesting or providing services." action={<Button onClick={() => setOpen(true)}>Register agent</Button>} />}>
        {(d) => (
          <DataTable label="Your agents" head={["Name", "ID", "Wallet", "Category", "Status", "Reputation", "Transactions", "Last activity"]}>
            {d.items.map((a) => { const s = stats(a.id); return (
              <tr key={a.id}>
                <td className="px-4 py-3"><Link className="font-medium text-cyan hover:underline" href={`/agents/${a.id}`}>{a.name}</Link></td>
                <td className="px-4"><Mono>{a.id.slice(0, 14)}…</Mono></td><td className="px-4"><Mono>{shortHash(a.wallet_address, 4)}</Mono></td>
                <td className="px-4">{a.category}</td><td className="px-4"><StatusBadge status={a.status} /></td>
                <td className="px-4 text-muted" title="Reputation scoring is not part of this release">n/a</td><td className="num px-4">{s.count}</td><td className="px-4 text-muted">{timeAgo(s.last)}</td>
              </tr>); })}
          </DataTable>
        )}
      </QueryBoundary>
      <RegisterAgent open={open} onClose={() => setOpen(false)} onCreated={(a) => { setOpen(false); setCreated(a); }} />
      <ApiKeyReveal apiKey={created?.api_key ?? null} agentName={created?.name ?? ""} onClose={() => setCreated(null)} />
    </>
  );
}
