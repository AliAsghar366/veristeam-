"use client";
import { use, useState } from "react";
import { AuditTrail } from "../../../../components/ui/extra";
import { EditAgent } from "../../../../components/agents/EditAgent";
import { ApiKeyReveal } from "../../../../components/agents/ApiKeyReveal";
import { Button, Card, Mono, PageHeader, QueryBoundary, StatusBadge } from "../../../../components/ui";
import { useCurrency } from "../../../../hooks/useCurrency";
import { useAgent, useTasks } from "../../../../hooks/queries";
import { useAction } from "../../../../hooks/useAction";
import { useSession } from "../../../../stores/session";
import { agentService } from "@/services";
import { timeAgo } from "@/lib/utils";
import type { Agent } from "@/types/api";

export default function AgentDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const agent = useAgent(id);
  const tasks = useTasks();
  const { user } = useSession();
  const { native } = useCurrency();
  const [key, setKey] = useState<Agent | null>(null);
  const [editing, setEditing] = useState(false);
  const toggle = useAction((a: Agent) => agentService.update(a.id, { status: a.status === "active" ? "inactive" : "active" }), { success: "Status updated" });
  const rotate = useAction((a: Agent) => agentService.rotateKey(a.id), { onSuccess: (a) => setKey(a) });

  return (
    <QueryBoundary q={agent}>
      {(a) => {
        const mine = a.owner_id === user?.id;
        const history = (tasks.data?.items ?? []).filter((t) => t.payer_agent_id === a.id || t.provider_agent_id === a.id);
        return (
          <>
            <PageHeader title={a.name} subtitle={a.description || "No description"}
              actions={mine ? <><Button variant="secondary" onClick={() => setEditing(true)}>Edit</Button><Button variant="secondary" loading={toggle.isPending} onClick={() => toggle.mutate(a)} disabled={a.status === "suspended"}>{a.status === "active" ? "Deactivate" : "Activate"}</Button>
                <Button variant="secondary" loading={rotate.isPending} onClick={() => { if (confirm("Rotate the API key? The old key stops working immediately.")) rotate.mutate(a); }}>Rotate API key</Button></> : undefined} />
            <div className="grid gap-5 lg:grid-cols-2">
              <Card><h2 className="mb-3 font-semibold">Identity</h2>
                <dl className="grid grid-cols-[120px_1fr] gap-3 text-sm">
                  <dt className="text-muted">ID</dt><dd><Mono>{a.id}</Mono></dd><dt className="text-muted">Status</dt><dd><StatusBadge status={a.status} /></dd>
                  <dt className="text-muted">Wallet</dt><dd><Mono>{a.wallet_address}</Mono></dd><dt className="text-muted">Category</dt><dd>{a.category}</dd>
                  <dt className="text-muted">Endpoint</dt><dd className="break-all">{a.endpoint ?? "—"}</dd><dt className="text-muted">Pricing</dt><dd className="num">{a.pricing_model.type === "fixed" ? `${a.pricing_model.fixed_price} ${native} fixed` : a.pricing_model.type === "time" ? `${a.pricing_model.rate} ${native} / ${a.pricing_model.unit}` : "per resource"}</dd>
                  <dt className="text-muted">Reputation</dt><dd className="text-muted">n/a (not in this release)</dd>
                </dl></Card>
              <Card><h2 className="mb-3 font-semibold">Spending permissions</h2>
                {mine ? <dl className="grid grid-cols-[150px_1fr] gap-3 text-sm"><dt className="text-muted">Max per task</dt><dd className="num">{a.spending_permissions?.max_per_task ? `${a.spending_permissions.max_per_task} ${native}` : "No limit"}</dd>
                  <dt className="text-muted">Allowed categories</dt><dd>{a.spending_permissions?.allowed_categories?.join(", ") || "Any"}</dd><dt className="text-muted">API key</dt><dd><Mono>{a.api_key_prefix ?? "—"}…</Mono></dd></dl>
                  : <p className="text-sm text-muted">Permissions are visible to the owner only.</p>}</Card>
            </div>
            <h2 className="mb-3 mt-8 font-semibold">Task history</h2>
            {history.length === 0 ? <p className="text-sm text-muted">No tasks yet.</p> : (
              <ul className="grid gap-2">{history.map((t) => <li key={t.id} className="panel flex items-center justify-between px-4 py-3 text-sm"><span><span className="font-medium">{t.service_type}</span> <Mono className="text-muted">{t.id.slice(0, 14)}…</Mono></span><span className="flex items-center gap-3"><span className="text-xs text-muted">{timeAgo(t.created_at)}</span><StatusBadge status={t.status} /></span></li>)}</ul>
            )}
            {mine && <EditAgent key={a.updated_at} agent={a} open={editing} onClose={() => setEditing(false)} />}
            {mine && <Card className="mt-8"><AuditTrail type="agent" id={a.id} /></Card>}
            <ApiKeyReveal apiKey={key?.api_key ?? null} agentName={a.name} onClose={() => setKey(null)} />
          </>
        );
      }}
    </QueryBoundary>
  );
}
