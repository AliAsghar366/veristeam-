"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { AgentNetwork } from "@/components/3d/AgentNetwork";
import { VolumeChart } from "@/components/charts/VolumeChart";
import { Amount, Button, Card, QueryBoundary, Skeleton, StatusBadge } from "@/components/ui";
import { useMyAgents, useOverview, useStreams, useTasks, useTransactions } from "@/hooks/queries";
import { useActivity } from "@/stores/activity";
import { timeAgo } from "@/lib/utils";
import type { Agent, Task } from "@/types/api";

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) {
  return <div className="panel p-4"><p className="text-xs text-muted">{label}</p><p className={`num mt-2 text-2xl font-bold ${tone ?? ""}`} data-testid={`kpi-${label.toLowerCase().replace(/[^a-z]+/g, "-")}`}>{value}</p>{sub && <p className="mt-1 font-mono text-xs text-muted">{sub}</p>}</div>;
}

function PaymentFlow({ task, agents }: { task?: Task; agents: Agent[] }) {
  const name = (id?: string) => agents.find((a) => a.id === id)?.name ?? (id ? id.slice(0, 12) : "—");
  if (!task) return <p className="py-10 text-center text-sm text-muted">No tasks yet. Request a service from the marketplace to see the flow.</p>;
  return (
    <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-2 py-4 text-center text-sm" data-testid="payment-flow">
      <div className="panel p-3"><p className="font-semibold">{name(task.payer_agent_id)}</p><p className="text-xs text-muted">payer</p></div>
      <span aria-hidden className="text-cyan">→</span>
      <div className="panel border-cyan/40 p-3"><p className="font-semibold">Escrow</p><StatusBadge status={task.status} /></div>
      <span aria-hidden className="text-cyan">→</span>
      <div className="panel p-3"><p className="font-semibold">{name(task.provider_agent_id)}</p><p className="text-xs text-muted">provider</p></div>
    </div>
  );
}

export default function Dashboard() {
  const router = useRouter();
  const overview = useOverview();
  const agents = useMyAgents();
  const tasks = useTasks();
  const streams = useStreams();
  const txs = useTransactions();
  const events = useActivity.useEvents();
  const [q, setQ] = useState("");

  const nodes = useMemo(() => {
    const activeProviders = new Set((streams.data?.items ?? []).filter((s) => s.status === "active").flatMap((s) => [s.payer_agent_id, s.provider_agent_id]));
    const disputed = new Set((tasks.data?.items ?? []).filter((t) => t.status === "disputed").flatMap((t) => [t.payer_agent_id, t.provider_agent_id]));
    return (agents.data?.items ?? []).map((a) => ({ id: a.id, name: a.name, status: a.status, active: activeProviders.has(a.id), disputed: disputed.has(a.id) }));
  }, [agents.data, streams.data, tasks.data]);

  const o = overview.data;
  const search = (e: React.FormEvent) => { e.preventDefault(); const v = q.trim(); if (v) router.push(v.startsWith("0x") ? `/transactions?q=${encodeURIComponent(v)}` : `/marketplace?q=${encodeURIComponent(v)}`); };

  return (
    <div className="grid gap-5">
      <form onSubmit={search} role="search" className="panel flex items-center gap-3 px-4">
        <span aria-hidden className="text-muted">⌕</span>
        <input aria-label="Search agents, services or transactions" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search agents, services, or a transaction hash…" className="min-h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted/60" />
      </form>

      <section className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <div className="panel relative overflow-hidden">
          <div className="grid gap-2 p-6 md:grid-cols-[minmax(0,320px)_1fr]">
            <div className="z-10 self-center">
              <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl"><span className="text-gradient">VeriStream</span></h1>
              <p className="mt-3 text-lg font-semibold leading-snug">Autonomous agent payment &amp; escrow rails</p>
              <p className="mt-2 text-sm text-muted">Stream micro-payments to agents, with verified settlement.</p>
              <div className="mt-6 flex flex-wrap gap-3"><Link href="/streams" className="rounded-full bg-gradient-to-r from-primary to-violet px-5 py-3 text-sm font-semibold text-white">Start Streaming →</Link><Link href="/developer" className="rounded-full border border-border px-5 py-3 text-sm font-medium">Explore Docs</Link></div>
            </div>
            <AgentNetwork nodes={nodes} onSelect={(id) => router.push(`/agents/${id}`)} />
          </div>
        </div>

        <Card className="panel">
          <div className="flex items-center justify-between"><h2 className="font-semibold">Network Overview</h2><span className="flex items-center gap-1.5 text-xs text-success"><span className="h-2 w-2 rounded-full bg-success" />{useActivity.useConnected() ? "Live" : "Offline"}</span></div>
          <div className="mt-2"><VolumeChart txs={txs.data?.items ?? []} height={110} /></div>
          {o ? (
            <dl className="mt-3 grid gap-3 text-sm">
              <div><dt className="text-xs text-muted">Total released</dt><dd className="num text-2xl font-bold">{o.escrows.released} <span className="text-sm text-muted">{o.currency}</span></dd></div>
              <div className="flex justify-between"><dt className="text-muted">Transactions</dt><dd className="num font-semibold">{txs.data?.total ?? "—"}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Verification success</dt><dd className="num font-semibold">{o.verifications.success_rate === null ? "—" : `${Math.round(o.verifications.success_rate * 100)}%`}</dd></div>
            </dl>
          ) : <Skeleton className="mt-4 h-24" />}
        </Card>
      </section>

      <QueryBoundary q={overview} skeleton={<div className="grid grid-cols-2 gap-4 lg:grid-cols-6">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div>}>
        {(d) => (
          <section aria-label="Key metrics" className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
            <Kpi label="Escrow balance" value={`${d.escrows.locked} ${d.currency}`} sub="locked" />
            <Kpi label="Total payments" value={`${d.escrows.released} ${d.currency}`} sub="released" />
            <Kpi label="Active agents" value={String(d.agents.active)} sub={`of ${d.agents.total}`} tone="text-cyan" />
            <Kpi label="Active streams" value={String(d.streams.active)} sub={`${d.streams.total} total`} tone="text-violet" />
            <Kpi label="Settlements" value={String((d.tasks.by_status.settled ?? 0) + (d.tasks.by_status.resolved ?? 0))} sub="successful" tone="text-success" />
            <Kpi label="Failed / disputed" value={String((d.tasks.by_status.rejected ?? 0) + (d.tasks.by_status.disputed ?? 0) + (d.tasks.by_status.expired ?? 0))} sub="needs review" tone="text-warning" />
          </section>
        )}
      </QueryBoundary>

      <section className="grid gap-5 lg:grid-cols-2">
        <Card className="panel">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Your Agent Activity</h2><Link href="/tasks" className="text-sm text-cyan">View all →</Link></div>
          <QueryBoundary q={tasks} isEmpty={(d) => d.items.length === 0} empty={<p className="py-8 text-center text-sm text-muted">No activity yet.</p>}>
            {(d) => <ul className="grid gap-2">{d.items.slice(0, 4).map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-bg/40 px-3 py-2.5 text-sm">
                <div className="min-w-0"><p className="truncate font-medium">{t.service_type}</p><p className="font-mono text-xs text-muted">{t.id.slice(0, 14)}… · {timeAgo(t.created_at)}</p></div>
                <div className="text-right"><StatusBadge status={t.status} /><p className="num mt-1 text-xs text-muted"><Amount value={t.maximum_budget} currency={t.currency} /></p></div>
              </li>))}</ul>}
          </QueryBoundary>
        </Card>
        <Card className="panel">
          <div className="flex items-center justify-between"><h2 className="font-semibold">Payment Flow</h2><span className="rounded-full bg-success/15 px-2.5 py-0.5 text-xs text-success">Live</span></div>
          <PaymentFlow task={tasks.data?.items[0]} agents={agents.data?.items ?? []} />
        </Card>
      </section>

      <section className="grid gap-5 lg:grid-cols-[1.2fr_1fr_1fr]">
        <Card className="panel"><h2 className="mb-2 font-semibold">Transaction Volume</h2><VolumeChart txs={txs.data?.items ?? []} /></Card>
        <Card className="panel">
          <h2 className="mb-3 font-semibold">Supported Networks</h2>
          <ul className="grid gap-2 text-sm">
            <li className="flex items-center justify-between rounded-xl border border-cyan/40 px-3 py-2.5"><span>Base Sepolia</span><span className="text-xs text-success">supported</span></li>
            {["Base", "Ethereum", "Arbitrum"].map((n) => <li key={n} className="flex items-center justify-between rounded-xl border border-border px-3 py-2.5 text-muted"><span>{n}</span><span className="text-xs">planned</span></li>)}
          </ul>
        </Card>
        <Card className="panel bg-gradient-to-br from-primary/30 to-violet/30">
          <h2 className="text-xl font-bold">Build. Stream. Scale.</h2>
          <p className="mb-5 mt-2 text-sm text-muted">The payment rails for autonomous AI agents.</p>
          <Link href="/agents" className="inline-block rounded-full bg-gradient-to-r from-primary to-violet px-5 py-2.5 text-sm font-semibold text-white">Register an agent →</Link>
          <p className="mt-4 text-xs text-muted" data-testid="event-count">{events.length} live events this session</p>
        </Card>
      </section>
    </div>
  );
}
