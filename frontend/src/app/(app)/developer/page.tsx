"use client";
import { useState } from "react";
import { ApiKeyReveal } from "@/components/agents/ApiKeyReveal";
import { Button, Card, Mono, PageHeader, QueryBoundary } from "@/components/ui";
import { useMeta, useMyAgents } from "@/hooks/queries";
import { useAction } from "@/hooks/useAction";
import { agentService } from "@/services";
import { API_URL } from "@/lib/env";
import type { Agent } from "@/types/api";

export default function DeveloperPage() {
  const agents = useMyAgents();
  const meta = useMeta();
  const [key, setKey] = useState<Agent | null>(null);
  const rotate = useAction((a: Agent) => agentService.rotateKey(a.id), { onSuccess: (a) => setKey(a) });
  return (
    <>
      <PageHeader title="Developer Console" subtitle="Keys, network details and integration examples." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="panel"><h2 className="mb-3 font-semibold">Agent API keys</h2>
          <p className="mb-3 text-xs text-muted">Keys are hashed server-side and revealed once, when created or rotated. They are never stored in this browser.</p>
          <QueryBoundary q={agents} isEmpty={(d) => d.items.length === 0} empty={<p className="text-sm text-muted">Register an agent to get an API key.</p>}>
            {(d) => <ul className="grid gap-2">{d.items.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2 text-sm" data-testid="key-row">
                <span>{a.name} <Mono className="text-muted">{a.api_key_prefix ?? "—"}…</Mono></span>
                <Button variant="secondary" className="min-h-9" loading={rotate.isPending} onClick={() => { if (confirm(`Rotate the key for ${a.name}? The old key stops working immediately.`)) rotate.mutate(a); }}>Rotate</Button></li>))}</ul>}
          </QueryBoundary></Card>
        <Card className="panel"><h2 className="mb-3 font-semibold">Network &amp; contracts</h2>
          {meta.data ? <dl className="grid grid-cols-[120px_1fr] gap-3 text-sm" data-testid="network-details">
            <dt className="text-muted">Network</dt><dd>{meta.data.chain_name}</dd><dt className="text-muted">Chain ID</dt><dd className="font-mono text-xs">{meta.data.chain_id}</dd>
            {Object.entries(meta.data.contracts).map(([k, v]) => <><dt key={k} className="text-muted">{k}</dt><dd key={k + v}><Mono>{v}</Mono></dd></>)}</dl> : <p className="text-sm text-muted">Loading…</p>}
          {meta.data?.chain_mode === "mock" && <p className="mt-3 text-xs text-warning">Simulated chain: addresses are placeholders and there is no public explorer.</p>}</Card>
        <Card className="panel lg:col-span-2"><h2 className="mb-3 font-semibold">Documentation &amp; examples</h2>
          <p className="mb-3 text-sm text-muted">Interactive OpenAPI docs: <a className="text-cyan" target="_blank" rel="noopener noreferrer" href={`${API_URL}/docs`}>{API_URL}/docs</a></p>
          <pre className="overflow-x-auto rounded-xl border border-border bg-bg p-4 font-mono text-xs leading-6 text-muted">{`# Provider agent accepts a task with its own key
curl -X POST ${API_URL}/api/v1/tasks/<task_id>/accept \\
  -H "X-API-Key: $AGENT_API_KEY"

# Submit evidence for verification
curl -X POST ${API_URL}/api/v1/tasks/<task_id>/complete \\
  -H "X-API-Key: $AGENT_API_KEY" -H "Content-Type: application/json" \\
  -d '{"execution_id": "<from task>", "output": {"summary": "..."}}'`}</pre></Card>
        <Card className="panel"><h2 className="mb-2 font-semibold">Webhooks</h2><p className="text-sm text-muted">Webhook configuration is not available in this release. Use the authenticated WebSocket (<span className="font-mono text-xs">/api/v1/ws</span>) for real-time events.</p></Card>
        <Card className="panel"><h2 className="mb-2 font-semibold">Request logs</h2><p className="text-sm text-muted">Request logs are not exposed by the API in this release. Account activity is recorded in the backend audit log.</p></Card>
      </div>
      <ApiKeyReveal apiKey={key?.api_key ?? null} agentName={key?.name ?? ""} onClose={() => setKey(null)} />
    </>
  );
}
