"use client";
import { useState } from "react";
import { Copy, Plus, Trash2, Send } from "lucide-react";
import { ApiKeyReveal } from "@/components/agents/ApiKeyReveal";
import { NetBadge } from "@/components/ui/extra";
import { Button, Card, Field, Input, Modal, Mono, PageHeader, QueryBoundary, StatusBadge } from "@/components/ui";
import { useMeta, useMyAgents, useWebhooks } from "@/hooks/queries";
import { useAction } from "@/hooks/useAction";
import { accountService, agentService } from "@/services";
import { API_URL } from "@/lib/env";
import { useQuery } from "@tanstack/react-query";
import errorCodes from "@/lib/error-codes.json";
import type { Agent, Webhook } from "@/types/api";

const EVENTS = ["*", "agent.status_changed", "stream.started", "stream.updated", "stream.stopped", "escrow.created", "escrow.released", "escrow.refunded", "verification.completed", "transaction.confirmed", "transaction.failed"];
const HTTP: Record<string, number> = { unauthorized: 401, forbidden: 403, not_found: 404, conflict: 409, unprocessable: 422, validation_error: 422, rate_limited: 429, chain_unavailable: 503, bad_request: 400, chain_reverted: 409 };

function Deliveries({ hook, onClose }: { hook: Webhook; onClose: () => void }) {
  const q = useQuery({ queryKey: ["webhooks", hook.id, "deliveries"], queryFn: () => accountService.deliveries(hook.id) });
  return (
    <Modal open onClose={onClose} title="Delivery log" wide>
      <p className="mb-3 break-all font-mono text-xs text-muted">{hook.url}</p>
      <QueryBoundary q={q} isEmpty={(d) => d.length === 0} empty={<p className="py-6 text-center text-sm text-muted">No deliveries yet. Send a test delivery or wait for an event.</p>}>
        {(d) => <table className="w-full text-xs" aria-label="Webhook deliveries"><thead><tr className="text-left text-muted"><th className="py-1.5 font-medium">Event</th><th className="font-medium">Result</th><th className="font-medium">Attempts</th><th className="font-medium">Error</th></tr></thead>
          <tbody className="[&>tr]:border-t [&>tr]:border-white/10">{d.map((x) => <tr key={x.id}><td className="py-1.5 font-mono">{x.event_type}</td><td><StatusBadge status={x.success ? "confirmed" : "failed"} /> <span className="text-muted">{x.status_code ?? "no response"}</span></td><td className="num">{x.attempts}</td><td className="text-muted">{x.error ?? ""}</td></tr>)}</tbody></table>}
      </QueryBoundary>
    </Modal>
  );
}

export default function DeveloperPage() {
  const agents = useMyAgents();
  const meta = useMeta();
  const hooks = useWebhooks();
  const [key, setKey] = useState<Agent | null>(null);
  const [created, setCreated] = useState<Webhook | null>(null);
  const [adding, setAdding] = useState(false);
  const [url, setUrl] = useState("");
  const [evs, setEvs] = useState<string[]>(["*"]);
  const [logFor, setLogFor] = useState<Webhook | null>(null);
  const rotate = useAction((a: Agent) => agentService.rotateKey(a.id), { onSuccess: (a) => setKey(a) });
  const addHook = useAction(() => accountService.createWebhook(url, evs), { success: "Webhook created", onSuccess: (h) => { setAdding(false); setUrl(""); setCreated(h); } });
  const delHook = useAction((h: Webhook) => accountService.deleteWebhook(h.id), { success: "Webhook deleted" });
  const testHook = useAction((h: Webhook) => accountService.testWebhook(h.id), { success: "Test delivery queued" });

  return (
    <>
      <PageHeader title="Developer Console" subtitle="API docs, keys, webhooks, network details and integration examples." actions={<NetBadge />} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card><h2 className="mb-3 font-display font-semibold">Agent API keys</h2>
          <p className="mb-3 text-xs text-muted">Keys are hashed server-side and revealed once, when created or rotated. They are never stored in this browser.</p>
          <QueryBoundary q={agents} isEmpty={(d) => d.items.length === 0} empty={<p className="text-sm text-muted">Register an agent to get an API key.</p>}>
            {(d) => <ul className="grid gap-2">{d.items.map((a) => (
              <li key={a.id} className="glass-input flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm" data-testid="key-row">
                <span>{a.name} <Mono className="text-muted">{a.api_key_prefix ?? "none"}...</Mono></span>
                <Button variant="secondary" className="min-h-9" loading={rotate.isPending} onClick={() => { if (confirm(`Rotate the key for ${a.name}? The old key stops working immediately.`)) rotate.mutate(a); }}>Rotate</Button></li>))}</ul>}
          </QueryBoundary></Card>
        <Card><h2 className="mb-3 font-display font-semibold">Network and test environment</h2>
          {meta.data ? <dl className="grid grid-cols-[130px_1fr] gap-3 text-sm" data-testid="network-details">
            <dt className="text-muted">Network</dt><dd>{meta.data.chain_name}</dd><dt className="text-muted">Chain ID</dt><dd className="font-mono text-xs">{meta.data.chain_id}</dd>
            {Object.entries(meta.data.contracts).map(([k, v]) => <><dt key={k} className="text-muted">{k}</dt><dd key={k + v}><Mono>{v}</Mono></dd></>)}</dl> : <p className="text-sm text-muted">Loading...</p>}
          <p className="mt-3 text-xs text-muted">{meta.data?.chain_mode === "mock" ? "This deployment uses a simulated chain: addresses are placeholders, funding is simulated by the backend, and there is no public explorer. Use it to build and test integrations." : "Real chain mode: use testnet funds only. Contracts are unaudited."}</p></Card>

        <Card className="lg:col-span-2">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-display font-semibold">Webhooks</h2><Button variant="secondary" className="min-h-9" onClick={() => setAdding(true)}><Plus className="h-4 w-4" aria-hidden />Add webhook</Button></div>
          <p className="mb-3 text-xs text-muted">Signed with HMAC-SHA256 (<span className="font-mono">X-VeriStream-Signature</span>). The signing secret is shown once when you create the webhook.</p>
          <QueryBoundary q={hooks} isEmpty={(d) => d.length === 0} empty={<p className="py-4 text-center text-sm text-muted">No webhooks configured.</p>}>
            {(d) => <ul className="grid gap-2">{d.map((h) => (
              <li key={h.id} className="glass-input flex flex-wrap items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm" data-testid="webhook-row">
                <span className="min-w-0"><span className="block truncate font-mono text-xs">{h.url}</span><span className="text-xs text-muted">{h.events.join(", ")}</span></span>
                <span className="flex gap-2"><Button variant="secondary" className="min-h-9" onClick={() => setLogFor(h)}>Deliveries</Button><Button variant="secondary" className="min-h-9" aria-label={`Send test to ${h.url}`} onClick={() => testHook.mutate(h)}><Send className="h-4 w-4" aria-hidden /></Button><Button variant="danger" className="min-h-9" aria-label={`Delete webhook ${h.url}`} onClick={() => delHook.mutate(h)}><Trash2 className="h-4 w-4" aria-hidden /></Button></span>
              </li>))}</ul>}
          </QueryBoundary></Card>

        <Card className="lg:col-span-2"><h2 className="mb-3 font-display font-semibold">Documentation and request examples</h2>
          <p className="mb-3 text-sm text-muted">Interactive OpenAPI: <a className="text-cyan" target="_blank" rel="noopener noreferrer" href={`${API_URL}/docs`}>{API_URL}/docs</a></p>
          <pre className="glass-input overflow-x-auto rounded-xl p-4 font-mono text-xs leading-6 text-muted">{`# Provider agent accepts a task with its own key
curl -X POST ${API_URL}/api/v1/tasks/<task_id>/accept \\
  -H "X-API-Key: $AGENT_API_KEY"

# Submit evidence for verification
curl -X POST ${API_URL}/api/v1/tasks/<task_id>/complete \\
  -H "X-API-Key: $AGENT_API_KEY" -H "Content-Type: application/json" \\
  -d '{"execution_id": "<from task>", "output": {"summary": "..."}}'

# Report stream usage (idempotent on event_id)
curl -X POST ${API_URL}/api/v1/streams/<stream_id>/usage \\
  -H "X-API-Key: $AGENT_API_KEY" -H "Content-Type: application/json" \\
  -d '{"event_id": "evt-001", "quantity": "10"}'`}</pre></Card>

        <Card className="lg:col-span-2"><h2 className="mb-3 font-display font-semibold">Error reference</h2>
          <p className="mb-3 text-xs text-muted">Errors are <span className="font-mono">{`{"error": {"code", "message", "details"}}`}</span>. Handle by <span className="font-mono">code</span>, not by message.</p>
          <div className="flex flex-wrap gap-2" data-testid="error-reference">{(errorCodes as string[]).map((c) => <span key={c} className="glass-input rounded-lg px-2.5 py-1 font-mono text-xs">{c}{HTTP[c] ? <span className="text-muted"> {HTTP[c]}</span> : null}</span>)}</div></Card>
      </div>

      <Modal open={adding} onClose={() => setAdding(false)} title="Add webhook">
        <div className="grid gap-4">
          <Field id="hook-url" label="Endpoint URL" hint="Must be https in production. Redirects are not followed."><Input id="hook-url" placeholder="https://example.com/hooks/veristream" value={url} onChange={(e) => setUrl(e.target.value)} /></Field>
          <fieldset className="grid gap-2"><legend className="mb-1 text-xs font-medium text-muted">Events</legend>
            <div className="grid max-h-44 gap-1.5 overflow-y-auto">{EVENTS.map((e) => <label key={e} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={evs.includes(e)} onChange={(ev) => setEvs(ev.target.checked ? [...evs.filter((x) => (e === "*" ? false : x !== "*")), e] : evs.filter((x) => x !== e))} />{e === "*" ? "All events" : e}</label>)}</div></fieldset>
          <Button loading={addHook.isPending} disabled={!url || evs.length === 0} onClick={() => addHook.mutate()}>Create webhook</Button>
        </div>
      </Modal>
      <Modal open={!!created} onClose={() => setCreated(null)} title="Webhook signing secret">
        <p className="mb-3 text-sm text-warning">Copy this secret now. It is shown once.</p>
        <code data-testid="webhook-secret" className="glass-input block break-all rounded-xl p-3 font-mono text-xs">{created?.secret}</code>
        <div className="mt-4 flex gap-3"><Button variant="secondary" onClick={() => navigator.clipboard?.writeText(created?.secret ?? "")}><Copy className="h-4 w-4" aria-hidden />Copy</Button><Button onClick={() => setCreated(null)}>I stored it</Button></div>
      </Modal>
      {logFor && <Deliveries hook={logFor} onClose={() => setLogFor(null)} />}
      <ApiKeyReveal apiKey={key?.api_key ?? null} agentName={key?.name ?? ""} onClose={() => setKey(null)} />
    </>
  );
}
