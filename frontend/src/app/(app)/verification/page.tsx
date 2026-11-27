"use client";
import { CheckCircle2, XCircle } from "lucide-react";
import { useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { StatusVisual } from "@/components/3d/StatusVisual";
import { AuditTrail } from "@/components/ui/extra";
import { DataTable, EmptyState, Modal, Mono, PageHeader, QueryBoundary, StatusBadge } from "@/components/ui";
import { useTasks } from "@/hooks/queries";
import { verificationService } from "@/services";
import { timeAgo } from "@/lib/utils";
import type { Verification } from "@/types/api";

export default function VerificationPage() {
  const tasks = useTasks();
  const ids = (tasks.data?.items ?? []).map((t) => t.verification_id).filter((x): x is string => !!x);
  const results = useQueries({ queries: ids.map((id) => ({ queryKey: ["verifications", id], queryFn: () => verificationService.get(id) })) });
  const rows = results.map((r) => r.data).filter((v): v is Verification => !!v);
  const [sel, setSel] = useState<Verification | null>(null);
  const providerOf = (taskId: string) => tasks.data?.items.find((t) => t.id === taskId)?.provider_agent_id ?? "—";
  return (
    <>
      <PageHeader title="Verification Center" subtitle="A task is verified only when backend checks pass and the proof is recorded — never because an agent returned HTTP 200." />
      <QueryBoundary q={tasks} isEmpty={() => rows.length === 0} empty={<EmptyState title="No verifications yet" hint="Results appear here once a provider submits evidence." />}>
        {() => (
          <DataTable label="Verifications" head={["Verification", "Task", "Provider", "Method", "Status", "Evidence ref", "When"]}>
            {rows.map((v) => (
              <tr key={v.id} data-testid="verification-row">
                <td className="px-4 py-3"><button className="text-cyan hover:underline" onClick={() => setSel(v)}><Mono>{v.id.slice(0, 14)}…</Mono></button></td>
                <td className="px-4"><Mono>{v.task_id.slice(0, 14)}…</Mono></td><td className="px-4"><Mono>{providerOf(v.task_id).slice(0, 14)}…</Mono></td>
                <td className="px-4">{v.method}</td><td className="px-4"><StatusBadge status={v.status} /></td><td className="px-4"><Mono>{v.evidence_reference?.slice(0, 12) ?? "—"}…</Mono></td>
                <td className="px-4 text-muted">{timeAgo(v.verified_at ?? v.created_at)}</td>
              </tr>
            ))}
          </DataTable>
        )}
      </QueryBoundary>
      <Modal open={!!sel} onClose={() => setSel(null)} title="Verification result" wide>
        {sel && (
          <div data-testid="verification-detail">
            <div className="mb-2 flex items-center gap-3"><StatusBadge status={sel.status} /><Mono>{sel.id}</Mono></div>
            <StatusVisual variant="shield" tone={sel.status === "verified" ? "good" : sel.status === "pending" ? "pending" : sel.status === "rejected" ? "bad" : sel.status === "disputed" ? "special" : "neutral"}
              kind={sel.status === "verified" ? "verified" : sel.status === "pending" ? "pending" : sel.status === "rejected" ? "rejected" : "other"} label={`backend result: ${sel.status}`} />
            <p className="mb-3 text-xs text-muted">Artifact hash: <Mono>{sel.artifact_hash ?? "—"}</Mono></p>
            <ul className="grid gap-2">{(sel.result.checks ?? []).map((c) => (
              <li key={c.name} className="glass-input flex gap-3 rounded-xl px-3 py-2 text-sm">{c.passed ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-label="passed" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-label="failed" />}<div><p className="font-medium">{c.name}</p><p className="text-xs text-muted">{c.detail}</p></div></li>
            ))}</ul>
            <dl className="mt-4 grid grid-cols-[130px_1fr] gap-2 text-xs"><dt className="text-muted">Method</dt><dd>{sel.method}</dd><dt className="text-muted">Task</dt><dd><Mono>{sel.task_id}</Mono></dd><dt className="text-muted">Evidence reference</dt><dd><Mono>{sel.evidence_reference ?? "none"}</Mono></dd><dt className="text-muted">Verified at</dt><dd>{sel.verified_at ?? "pending"}</dd></dl>
            <div className="mt-5"><AuditTrail type="verification" id={sel.id} /></div>
          </div>
        )}
      </Modal>
    </>
  );
}
