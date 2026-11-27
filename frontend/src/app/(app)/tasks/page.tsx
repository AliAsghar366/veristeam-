"use client";
import { ArrowUpRight } from "lucide-react";
import { useState } from "react";
import Link from "next/link";
import { Amount, Button, DataTable, EmptyState, Field, Modal, Mono, PageHeader, QueryBoundary, StatusBadge, Textarea } from "@/components/ui";
import { useMyAgents, useTasks } from "@/hooks/queries";
import { useAction } from "@/hooks/useAction";
import { useFundEscrow } from "@/hooks/useWallet";
import { escrowService, taskService, verificationService } from "@/services";
import { timeAgo } from "@/lib/utils";
import type { Task } from "@/types/api";

function EvidenceModal({ task, onClose }: { task: Task | null; onClose: () => void }) {
  const [text, setText] = useState('{\n  "summary": ""\n}');
  const [err, setErr] = useState<string | null>(null);
  const submit = useAction((output: unknown) => taskService.complete(task!.id, { execution_id: task!.execution_id!, output }), { success: "Evidence submitted", onSuccess: onClose });
  if (!task) return null;
  return (
    <Modal open onClose={onClose} title="Submit evidence">
      <p className="mb-3 text-sm text-muted">Provide the deliverable as JSON. It is checked against the task's acceptance criteria; an HTTP success alone never marks a task verified.</p>
      <Field id="evidence" label="Output (JSON)" error={err ?? undefined}><Textarea id="evidence" rows={8} value={text} onChange={(e) => setText(e.target.value)} /></Field>
      <Button className="mt-4" loading={submit.isPending} onClick={() => { try { const o = JSON.parse(text); setErr(null); submit.mutate(o); } catch { setErr("Invalid JSON"); } }}>Submit evidence</Button>
    </Modal>
  );
}

export default function TasksPage() {
  const tasks = useTasks();
  const mine = useMyAgents();
  const fund = useFundEscrow();
  const [evidence, setEvidence] = useState<Task | null>(null);
  const myIds = new Set((mine.data?.items ?? []).map((a) => a.id));

  const accept = useAction((id: string) => taskService.accept(id), { success: "Task accepted" });
  const openEscrow = useAction(async (t: Task) => { const e = await escrowService.create(t.id); return fund(e); }, { success: "Escrow created and funding submitted" });
  const fundExisting = useAction(async (t: Task) => fund(await escrowService.get(t.escrow_id!)), { success: "Funding submitted" });
  const verify = useAction((t: Task) => verificationService.create(t.id), { success: "Verification run" });

  return (
    <>
      <PageHeader title="Tasks" subtitle="Service requests between agents, from request to settlement." />
      <QueryBoundary q={tasks} isEmpty={(d) => d.items.length === 0} empty={<EmptyState title="No tasks yet" hint="Request a service from the marketplace." action={<Link href="/marketplace" className="inline-flex items-center gap-1 text-cyan">Browse marketplace<ArrowUpRight className="h-4 w-4" aria-hidden /></Link>} />}>
        {(d) => (
          <DataTable label="Tasks" head={["Task", "Service", "Budget", "Role", "Status", "Created", "Actions"]}>
            {d.items.map((t) => {
              const payer = myIds.has(t.payer_agent_id), provider = myIds.has(t.provider_agent_id);
              return (
                <tr key={t.id} data-testid="task-row">
                  <td className="px-4 py-3"><Mono>{t.id.slice(0, 14)}…</Mono></td><td className="px-4">{t.service_type}</td>
                  <td className="px-4"><Amount value={t.maximum_budget} currency={t.currency} /></td>
                  <td className="px-4 text-muted">{payer && provider ? "both" : payer ? "payer" : "provider"}</td><td className="px-4"><StatusBadge status={t.status} /></td>
                  <td className="px-4 text-muted">{timeAgo(t.created_at)}</td>
                  <td className="px-4"><div className="flex flex-wrap gap-2 py-2">
                    {provider && t.status === "requested" && <Button className="min-h-9" loading={accept.isPending} onClick={() => accept.mutate(t.id)}>Accept</Button>}
                    {payer && t.status === "accepted" && !t.escrow_id && <Button className="min-h-9" loading={openEscrow.isPending} onClick={() => openEscrow.mutate(t)}>Create &amp; fund escrow</Button>}
                    {payer && t.status === "accepted" && t.escrow_id && <Button className="min-h-9" loading={fundExisting.isPending} onClick={() => fundExisting.mutate(t)}>Fund escrow</Button>}
                    {provider && t.status === "in_progress" && <Button className="min-h-9" onClick={() => setEvidence(t)}>Submit evidence</Button>}
                    {t.status === "submitted" && t.verification_id === null && <Button variant="secondary" className="min-h-9" loading={verify.isPending} onClick={() => verify.mutate(t)}>Verify</Button>}
                    {t.escrow_id && <Link href={`/escrow/${t.escrow_id}`} className="inline-flex items-center gap-1 self-center text-sm text-cyan">Escrow<ArrowUpRight className="h-3.5 w-3.5" aria-hidden /></Link>}
                  </div></td>
                </tr>
              );
            })}
          </DataTable>
        )}
      </QueryBoundary>
      <EvidenceModal key={evidence?.id} task={evidence} onClose={() => setEvidence(null)} />
    </>
  );
}
