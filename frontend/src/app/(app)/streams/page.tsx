"use client";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Amount, Button, Card, DataTable, EmptyState, Field, Input, Modal, Mono, PageHeader, QueryBoundary, Select, StatusBadge } from "@/components/ui";
import { useEscrows, useLedger, useStreams } from "@/hooks/queries";
import { useCurrency } from "@/hooks/useCurrency";
import { useAction } from "@/hooks/useAction";
import { streamSchema } from "@/schemas/forms";
import { streamService } from "@/services";
import { timeAgo } from "@/lib/utils";
import type { Stream } from "@/types/api";

type SF = { escrow: string; limit: string; rate: string; unit: string; duration: number };

function CreateStream({ open, onClose }: { open: boolean; onClose: () => void }) {
  const escrows = useEscrows();
  const { register, handleSubmit, formState: { errors } } = useForm<SF>({ resolver: zodResolver(streamSchema) as never, defaultValues: { unit: "second", duration: 0 } as never });
  const { native } = useCurrency();
  const create = useAction((v: SF) => streamService.create({ escrow_id: v.escrow, authorized_limit: v.limit, rate: v.rate, unit: v.unit, duration_seconds: Number(v.duration) || undefined }), { success: "Stream started", onSuccess: onClose });
  const [selEscrow, setSelEscrow] = useState("");
  const eligible = (escrows.data?.items ?? []).filter((e) => e.payment_mode === "stream" && ["FUNDED", "TASK_IN_PROGRESS", "AWAITING_VERIFICATION"].includes(e.status));
  const cur = eligible.find((e) => e.id === selEscrow)?.currency ?? native;
  return (
    <Modal open={open} onClose={onClose} title="Start payment stream">
      <form onSubmit={handleSubmit((v) => create.mutate(v))} className="grid gap-4" noValidate>
        <Field id="escrow" label="Funded streaming escrow" error={errors.escrow?.message} hint={eligible.length === 0 ? "None available: create a task with 'Streamed usage' and fund its escrow first." : undefined}>
          <Select id="escrow" {...register("escrow", { onChange: (e) => setSelEscrow(e.target.value) })}><option value="">Choose…</option>{eligible.map((e) => <option key={e.id} value={e.id}>{e.id.slice(0, 14)}… · {e.deposit_amount} {e.currency}</option>)}</Select>
        </Field>
        <Field id="limit" label={`Authorized limit (${cur})`} error={errors.limit?.message}><Input id="limit" inputMode="decimal" {...register("limit")} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field id="rate" label={`Rate (${cur} per unit)`} error={errors.rate?.message}><Input id="rate" inputMode="decimal" {...register("rate")} /></Field>
          <Field id="unit" label="Unit" error={errors.unit?.message}><Input id="unit" {...register("unit")} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field id="token" label="Token" hint="Set by the escrow's asset."><Select id="token" disabled value={cur}><option value={cur}>{cur}</option></Select></Field>
          <Field id="duration" label="Duration cap" error={errors.duration?.message}>
            <Select id="duration" {...register("duration")}><option value={0}>No time cap</option><option value={3600}>1 hour</option><option value={86400}>24 hours</option><option value={604800}>7 days</option></Select>
          </Field>
        </div>
        <Button type="submit" loading={create.isPending}>Start stream</Button>
      </form>
    </Modal>
  );
}

function StreamDetail({ s, onClose }: { s: Stream; onClose: () => void }) {
  const [qty, setQty] = useState("10");
  const usage = useAction(() => streamService.usage(s.id, qty), { success: "Usage recorded (off-chain)" });
  const settle = useAction(() => streamService.settle(s.id), { success: "Settlement checkpoint submitted" });
  const stop = useAction(() => streamService.stop(s.id), { success: "Stream stopped" });
  const pause = useAction(() => streamService.pause(s.id), { success: "Stream paused" });
  const resume = useAction(() => streamService.resume(s.id), { success: "Stream resumed" });
  const ledger = useLedger(s.id);
  const pct = Math.min(100, (Number(s.consumed_amount) / Number(s.authorized_limit)) * 100 || 0);
  return (
    <Modal open onClose={onClose} title={`Stream ${s.id.slice(0, 14)}…`} wide>
      <div className="grid gap-5 sm:grid-cols-2">
        <Card className="border-violet/40"><p className="text-xs font-semibold text-violet">OFF-CHAIN ACCOUNTING</p>
          <p className="mt-1 text-xs text-muted">Metered usage; updates continuously and costs no gas.</p>
          <dl className="mt-3 grid gap-2 text-sm"><div className="flex justify-between"><dt className="text-muted">Consumed</dt><dd data-testid="consumed"><Amount value={s.consumed_amount} currency={s.currency} /></dd></div>
            <div className="flex justify-between"><dt className="text-muted">Remaining</dt><dd data-testid="remaining"><Amount value={s.remaining_amount} currency={s.currency} /></dd></div>
            <div className="flex justify-between"><dt className="text-muted">Authorized limit</dt><dd><Amount value={s.authorized_limit} currency={s.currency} /></dd></div></dl>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-border" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Consumed share of limit"><div className="h-full bg-gradient-to-r from-primary to-violet" style={{ width: `${pct}%` }} /></div></Card>
        <Card className="border-cyan/40"><p className="text-xs font-semibold text-cyan">ON-CHAIN SETTLEMENT</p>
          <p className="mt-1 text-xs text-muted">Cumulative checkpoints paid from escrow to the provider.</p>
          <dl className="mt-3 grid gap-2 text-sm"><div className="flex justify-between"><dt className="text-muted">Settled</dt><dd data-testid="settled"><Amount value={s.settled_amount} currency={s.currency} /></dd></div>
            <div className="flex justify-between"><dt className="text-muted">Awaiting settlement</dt><dd><Amount value={s.unsettled_amount} currency={s.currency} /></dd></div>
            <div className="flex justify-between"><dt className="text-muted">Checkpoints</dt><dd className="num">{s.settlement_nonce}</dd></div></dl></Card>
      </div>
      <div className="mt-5 flex flex-wrap items-end gap-3">
        {s.status === "active" && <Button variant="secondary" loading={pause.isPending} onClick={() => pause.mutate()}>Pause</Button>}
        {s.status === "paused" && <Button variant="secondary" loading={resume.isPending} onClick={() => resume.mutate()}>Resume</Button>}
        {s.status !== "stopped" && <>
          <Field id="qty" label={`Report usage (${s.unit}s)`}><Input id="qty" className="w-32" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
          <Button variant="secondary" loading={usage.isPending} onClick={() => usage.mutate()}>Record usage</Button>
          <Button loading={settle.isPending} onClick={() => settle.mutate()}>Settle on-chain</Button>
          <Button variant="danger" loading={stop.isPending} onClick={() => stop.mutate()}>Stop stream</Button></>}
      </div>
      <div className="mt-6">
        <h3 className="mb-2 font-display text-sm font-semibold">Accrual and settlement history</h3>
        <div className="max-h-56 overflow-y-auto" data-testid="ledger">
          <table className="w-full text-xs" aria-label="Stream ledger"><thead><tr className="text-left text-muted"><th className="py-1.5 font-medium">Type</th><th className="font-medium">Amount</th><th className="font-medium">Detail</th><th className="text-right font-medium">When</th></tr></thead>
            <tbody className="[&>tr]:border-t [&>tr]:border-white/10">{(ledger.data?.items ?? []).map((e) => (
              <tr key={e.id}><td className="py-1.5"><span className={e.event_type === "settlement" ? "text-cyan" : "text-violet-300"}>{e.event_type === "settlement" ? "on-chain settlement" : e.event_type === "usage" ? "off-chain usage" : e.event_type}</span></td><td className="num">{e.amount}</td><td className="font-mono text-muted">{e.quantity ? `${e.quantity} ${s.unit}` : e.resource ?? ""}</td><td className="text-right text-muted">{timeAgo(e.created_at)}</td></tr>))}
              {(ledger.data?.items ?? []).length === 0 && <tr><td colSpan={4} className="py-4 text-center text-muted">No entries yet.</td></tr>}</tbody></table>
        </div>
      </div>
      {s.expires_at && <p className="mt-3 text-xs text-muted">Duration cap: usage is rejected after {s.expires_at}.</p>}
    </Modal>
  );
}

export default function StreamsPage() {
  const streams = useStreams();
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const selected = streams.data?.items.find((s) => s.id === sel);
  return (
    <>
      <PageHeader title="Payment Streams" subtitle="Usage is accounted off-chain and settled on-chain in checkpoints." actions={<Button onClick={() => setOpen(true)}>Start stream</Button>} />
      <QueryBoundary q={streams} isEmpty={(d) => d.items.length === 0} empty={<EmptyState title="No streams yet" hint="Streams meter an agent's usage against a funded escrow." action={<Button onClick={() => setOpen(true)}>Start stream</Button>} />}>
        {(d) => (
          <DataTable label="Payment streams" head={["Stream", "Rate", "Authorized", "Consumed", "Remaining", "Settled", "Status", "Started"]}>
            {d.items.map((s) => (
              <tr key={s.id} className="cursor-pointer hover:bg-bg/40" data-testid="stream-row">
                <td className="px-4 py-3"><button className="text-cyan hover:underline" onClick={() => setSel(s.id)}><Mono>{s.id.slice(0, 14)}…</Mono></button></td>
                <td className="num px-4">{s.rate} / {s.unit}</td><td className="px-4"><Amount value={s.authorized_limit} currency="" /></td><td className="px-4"><Amount value={s.consumed_amount} currency="" /></td>
                <td className="px-4"><Amount value={s.remaining_amount} currency="" /></td><td className="px-4"><Amount value={s.settled_amount} currency="" /></td>
                <td className="px-4"><StatusBadge status={s.status} /></td><td className="px-4 text-muted">{timeAgo(s.started_at)}</td>
              </tr>
            ))}
          </DataTable>
        )}
      </QueryBoundary>
      <CreateStream open={open} onClose={() => setOpen(false)} />
      {selected && <StreamDetail s={selected} onClose={() => setSel(null)} />}
    </>
  );
}
