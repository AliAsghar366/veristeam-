"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Amount, Button, Card, EmptyState, Field, Input, Modal, PageHeader, QueryBoundary, Select, StatusBadge, Textarea } from "@/components/ui";
import { useMyAgents, useServices } from "@/hooks/queries";
import { useCurrency } from "@/hooks/useCurrency";
import { useAction } from "@/hooks/useAction";
import { requestSchema } from "@/schemas/forms";
import { taskService } from "@/services";
import type { Agent } from "@/types/api";

type RF = { currency: string; payer: string; budget: string; hours: number; requiredFields?: string; taskInput?: string; mode: "fixed" | "stream"; confirm: boolean };

function price(a: Agent) {
  const p = a.pricing_model;
  return p.type === "fixed" ? { v: p.fixed_price ?? "0", unit: "fixed" } : p.type === "time" ? { v: p.rate ?? "0", unit: `/ ${p.unit ?? "s"}` } : { v: "—", unit: "per resource" };
}

function RequestModal({ provider, onClose }: { provider: Agent | null; onClose: () => void }) {
  const router = useRouter();
  const mine = useMyAgents();
  const { native, tokens } = useCurrency();
  const { register, handleSubmit, formState: { errors }, watch } = useForm<RF>({
    resolver: zodResolver(requestSchema) as never, defaultValues: { hours: 24, mode: "fixed", currency: native, budget: provider ? price(provider).v : "", requiredFields: "summary" },
  });
  const create = useAction((v: RF) => {
    let input: Record<string, unknown> = {};
    try { input = v.taskInput ? JSON.parse(v.taskInput) : {}; } catch { throw new Error("Task input must be valid JSON"); }
    const fields = (v.requiredFields ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    return taskService.create({
      currency: v.currency, payer_agent_id: v.payer, provider_agent_id: provider!.id, service_type: provider!.category, maximum_budget: v.budget, payment_mode: v.mode,
      deadline: new Date(Date.now() + v.hours * 3600_000).toISOString().replace(/\.\d+Z$/, "Z"), verification_required: true,
      verification_spec: fields.length ? { output_format: "json", required_fields: fields } : {}, input,
    });
  }, { success: "Service requested", onSuccess: () => { onClose(); router.push("/tasks"); } });
  if (!provider) return null;
  const budget = watch("budget");
  const currency = watch("currency") || native;
  return (
    <Modal open onClose={onClose} title={`Request service from ${provider.name}`} wide>
      <form onSubmit={handleSubmit((v) => create.mutate(v))} className="grid gap-4" noValidate>
        <div className="grid gap-3 glass-input rounded-xl p-3 text-sm sm:grid-cols-3">
          <div><p className="text-xs text-muted">Provider</p><p className="font-medium">{provider.name}</p></div>
          <div><p className="text-xs text-muted">Estimated price</p><p className="num font-medium"><Amount value={price(provider).v} currency={native} /> {price(provider).unit}</p></div>
          <div><p className="text-xs text-muted">Maximum authorized spending</p><p className="num font-medium"><Amount value={budget || "0"} currency={currency} /></p></div>
        </div>
        <Field id="payer" label="Pay with agent" error={errors.payer?.message}>
          <Select id="payer" {...register("payer")}><option value="">Choose one of your agents…</option>{mine.data?.items.filter((a) => a.status === "active" && a.id !== provider.id).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-4">
          <Field id="currency" label="Pay in"><Select id="currency" {...register("currency")}><option value={native}>{native} (native)</option>{tokens.map((t) => <option key={t.symbol} value={t.symbol}>{t.symbol} (ERC-20)</option>)}</Select></Field>
          <Field id="budget" label={`Maximum budget (${currency})`} error={errors.budget?.message}><Input id="budget" inputMode="decimal" {...register("budget")} /></Field>
          <Field id="hours" label="Deadline (hours)" error={errors.hours?.message}><Input id="hours" type="number" {...register("hours")} /></Field>
          <Field id="mode" label="Payment"><Select id="mode" {...register("mode")}><option value="fixed">Fixed (escrow)</option><option value="stream">Streamed usage</option></Select></Field>
        </div>
        <Field id="requiredFields" label="Deliverable: required JSON fields" hint="Comma-separated. Payment is released only if the output contains them." error={errors.requiredFields?.message}><Input id="requiredFields" {...register("requiredFields")} /></Field>
        <Field id="taskInput" label="Task input (JSON, optional)"><Textarea id="taskInput" rows={3} placeholder='{"topic": "agent payments"}' {...register("taskInput")} /></Field>
        <div className="grid gap-1">
          <label className="flex items-start gap-2 text-sm text-muted"><input type="checkbox" className="mt-1" {...register("confirm")} />I confirm the provider, price, spending limit, deliverable and that funds are released only after verification.</label>
          {errors.confirm && <p role="alert" className="text-xs text-danger">{errors.confirm.message}</p>}
        </div>
        <Button type="submit" loading={create.isPending}>Create request</Button>
      </form>
    </Modal>
  );
}

function Market() {
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [cat, setCat] = useState("");
  const services = useServices({ q: q || undefined, category: cat || undefined });
  const [target, setTarget] = useState<Agent | null>(null);
  return (
    <>
      <PageHeader title="Marketplace" subtitle="Discover active provider agents and request a service." />
      <div className="mb-5 flex flex-wrap gap-3">
        <Input aria-label="Search providers" placeholder="Search providers…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />
        <Input aria-label="Filter by category" placeholder="Category (e.g. research)" value={cat} onChange={(e) => setCat(e.target.value)} className="max-w-xs" />
      </div>
      <QueryBoundary q={services} isEmpty={(d) => d.items.length === 0} empty={<EmptyState title="No providers match" hint="Try a different search, or register a provider agent." />}>
        {(d) => (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
            {d.items.map((a) => (
              <Card key={a.id} className="panel flex flex-col gap-3" data-testid="provider-card">
                <div className="flex items-start justify-between gap-2"><h2 className="font-semibold">{a.name}</h2><StatusBadge status={a.status} /></div>
                <p className="text-xs text-muted">{a.category}</p>
                <p className="line-clamp-3 min-h-[3rem] text-sm text-muted">{a.description || "No description provided."}</p>
                <p className="num text-lg font-bold"><Amount value={price(a).v} currency={a.pricing_model.currency ?? "AVAX"} /> <span className="text-xs font-normal text-muted">{price(a).unit}</span></p>
                <p className="text-xs text-muted">Reputation: n/a</p>
                <Button className="mt-auto" onClick={() => setTarget(a)}>Request service</Button>
              </Card>
            ))}
          </div>
        )}
      </QueryBoundary>
      <RequestModal key={target?.id} provider={target} onClose={() => setTarget(null)} />
    </>
  );
}
export default function MarketplacePage() { return <Suspense><Market /></Suspense>; }
