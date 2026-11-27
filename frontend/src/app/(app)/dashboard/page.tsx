"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowRight, ArrowUpRight, Bot, CircleDollarSign, FileText, Lock, Radio, Search, ShieldCheck, Vault, Waves, AlertTriangle, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { AgentNetwork } from "@/components/3d/AgentNetwork";
import { VolumeChart } from "@/components/charts/VolumeChart";
import { Amount, Card, QueryBoundary, Skeleton, StatusBadge } from "@/components/ui";
import { useBalance } from "wagmi";
import { useAudit, useMeta, useMyAgents, useOverview, useStreams, useTasks, useTransactions } from "@/hooks/queries";
import { useWallet } from "@/hooks/useWallet";
import { NetworkPanel } from "@/components/payments/NetworkPanel";
import { FaucetCard } from "@/components/payments/FaucetCard";
import { TxLink } from "@/components/payments/TxLink";
import { netKind } from "@/lib/network";
import { useActivity } from "@/stores/activity";
import { timeAgo } from "@/lib/utils";
import type { Agent, Task } from "@/types/api";

function Kpi({ label, value, sub, tone, Icon }: { label: string; value: string; sub?: string; tone?: string; Icon: LucideIcon }) {
  return (
    <div className="glass glass-interactive p-4">
      <div className="flex items-center justify-between"><p className="text-xs text-muted">{label}</p><span className="icon-chip h-8 w-8"><Icon className={`h-4 w-4 ${tone ?? "text-cyan"}`} aria-hidden /></span></div>
      <p className="num mt-3 font-display text-2xl font-bold" data-testid={`kpi-${label.toLowerCase().replace(/[^a-z]+/g, "-")}`}>{value}</p>
      {sub && <p className="mt-1 font-mono text-xs text-muted">{sub}</p>}
    </div>
  );
}

function FlowNode({ title, sub, Icon, accent }: { title: string; sub: React.ReactNode; Icon: LucideIcon; accent?: boolean }) {
  return (
    <div className={`glass flex flex-col items-center gap-2 px-3 py-4 text-center ${accent ? "shadow-[0_0_40px_-8px_rgba(34,211,238,.45)]" : ""}`}>
      <span className="icon-chip h-11 w-11"><Icon className={`h-5 w-5 ${accent ? "text-cyan" : "text-indigo-200"}`} aria-hidden /></span>
      <p className="max-w-full truncate text-sm font-semibold">{title}</p><div className="text-xs text-muted">{sub}</div>
    </div>
  );
}

function PaymentFlow({ task, agents }: { task?: Task; agents: Agent[] }) {
  const name = (id?: string) => agents.find((a) => a.id === id)?.name ?? (id ? id.slice(0, 12) : "-");
  if (!task) return <p className="py-10 text-center text-sm text-muted">No tasks yet. Request a service from the marketplace to see the flow.</p>;
  return (
    <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-2 py-4" data-testid="payment-flow">
      <FlowNode title={name(task.payer_agent_id)} sub="payer" Icon={Bot} />
      <ArrowRight className="h-5 w-5 text-cyan" aria-hidden />
      <FlowNode title="Escrow" sub={<StatusBadge status={task.status} />} Icon={Vault} accent />
      <ArrowRight className="h-5 w-5 text-cyan" aria-hidden />
      <FlowNode title={name(task.provider_agent_id)} sub="provider" Icon={Bot} />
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
  const connected = useActivity.useConnected();
  const [q, setQ] = useState("");
  const wallet = useWallet();
  const meta = useMeta();
  const audit = useAudit();
  const simulated = netKind(meta.data) === "simulated";
  const bal = useBalance({ address: wallet.address, query: { enabled: !!wallet.address && !simulated } });

  const nodes = useMemo(() => {
    const active = new Set((streams.data?.items ?? []).filter((s) => s.status === "active").flatMap((s) => [s.payer_agent_id, s.provider_agent_id]));
    const disputed = new Set((tasks.data?.items ?? []).filter((t) => t.status === "disputed").flatMap((t) => [t.payer_agent_id, t.provider_agent_id]));
    return (agents.data?.items ?? []).map((a) => ({ id: a.id, name: a.name, status: a.status, category: a.category, active: active.has(a.id), disputed: disputed.has(a.id) }));
  }, [agents.data, streams.data, tasks.data]);

  const o = overview.data;
  const search = (e: React.FormEvent) => { e.preventDefault(); const v = q.trim(); if (v) router.push(v.startsWith("0x") ? `/transactions?q=${encodeURIComponent(v)}` : `/marketplace?q=${encodeURIComponent(v)}`); };

  return (
    <div className="grid gap-5">
      <form onSubmit={search} role="search" className="glass flex items-center gap-3 px-4">
        <Search className="h-4 w-4 text-muted" aria-hidden />
        <input aria-label="Search agents, services or transactions" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search agents, services, or a transaction hash" className="min-h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted/60" />
      </form>

      <section className="grid gap-5 xl:grid-cols-[1fr_350px]">
        <div className="glass glass-strong relative overflow-hidden">
          <div className="pointer-events-none absolute -left-20 -top-24 h-72 w-72 rounded-full bg-indigo-500/30 blur-3xl" aria-hidden />
          <div className="relative grid gap-2 p-6 md:grid-cols-[minmax(0,330px)_1fr]">
            <div className="z-10 self-center">
              <p className="eyebrow">Control plane</p>
              <h1 className="mt-2 font-display text-4xl font-bold sm:text-5xl"><span className="text-gradient">VeriStream</span></h1>
              <p className="mt-3 text-lg font-semibold leading-snug">Autonomous agent payment and escrow rails</p>
              <p className="mt-2 text-sm text-slate-300">Stream micro-payments to agents, with verified settlement.</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href="/streams" className="btn-primary inline-flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold text-white">Start streaming<ArrowRight className="h-4 w-4" aria-hidden /></Link>
                <Link href="/developer" className="glass-input inline-flex items-center gap-2 rounded-full px-5 py-3 text-sm font-medium transition hover:bg-white/10"><FileText className="h-4 w-4" aria-hidden />Explore docs</Link>
              </div>
            </div>
            <AgentNetwork nodes={nodes} onSelect={(id) => router.push(`/agents/${id}`)} />
          </div>
        </div>

        <Card>
          <div className="flex items-center justify-between"><h2 className="font-display font-semibold">Network Overview</h2><span className="flex items-center gap-1.5 text-xs text-success"><span className="h-2 w-2 rounded-full bg-success shadow-[0_0_8px_#10B981]" />{connected ? "Live" : "Offline"}</span></div>
          <div className="mt-2"><VolumeChart txs={txs.data?.items ?? []} height={120} /></div>
          {o ? (
            <dl className="mt-3 grid gap-3 text-sm">
              <div><dt className="text-xs text-muted">Total released</dt><dd className="num font-display text-3xl font-bold">{o.escrows.released} <span className="text-sm font-normal text-muted">{o.currency}</span></dd></div>
              <div className="hairline" />
              <div className="flex justify-between"><dt className="text-muted">Transactions</dt><dd className="num font-semibold">{txs.data?.total ?? "-"}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Verification success</dt><dd className="num font-semibold">{o.verifications.success_rate === null ? "-" : `${Math.round(o.verifications.success_rate * 100)}%`}</dd></div>
            </dl>
          ) : <Skeleton className="mt-4 h-24" />}
        </Card>
      </section>

      <QueryBoundary q={overview} skeleton={<div className="grid grid-cols-2 gap-4 lg:grid-cols-6">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-28" />)}</div>}>
        {(d) => (
          <section aria-label="Key metrics" className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
            <Kpi label="Escrow balance" value={`${d.escrows.locked} ${d.currency}`} sub="locked" Icon={Lock} />
            <Kpi label="Total payments" value={`${d.escrows.released} ${d.currency}`} sub="released" Icon={CircleDollarSign} tone="text-emerald-300" />
            <Kpi label="Active agents" value={String(d.agents.active)} sub={`of ${d.agents.total}`} Icon={Users} />
            <Kpi label="Active streams" value={String(d.streams.active)} sub={`${d.streams.total} total`} Icon={Waves} tone="text-violet-300" />
            <Kpi label="Settlements" value={String((d.tasks.by_status.settled ?? 0) + (d.tasks.by_status.resolved ?? 0))} sub="successful" Icon={ShieldCheck} tone="text-emerald-300" />
            <Kpi label="Failed / disputed" value={String((d.tasks.by_status.rejected ?? 0) + (d.tasks.by_status.disputed ?? 0) + (d.tasks.by_status.expired ?? 0))} sub="needs review" Icon={AlertTriangle} tone="text-amber-300" />
          </section>
        )}
      </QueryBoundary>

      <section className="grid gap-5 lg:grid-cols-2">
        <Card>
          <div className="mb-3 flex items-center justify-between"><h2 className="font-display font-semibold">Your Agent Activity</h2><Link href="/tasks" className="inline-flex items-center gap-1 text-sm text-cyan">View all<ArrowUpRight className="h-4 w-4" aria-hidden /></Link></div>
          <QueryBoundary q={tasks} isEmpty={(d) => d.items.length === 0} empty={<p className="py-8 text-center text-sm text-muted">No activity yet.</p>}>
            {(d) => <ul className="grid gap-2">{d.items.slice(0, 4).map((t) => (
              <li key={t.id} className="glass-input flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm">
                <span className="icon-chip shrink-0"><Bot className="h-[18px] w-[18px] text-indigo-200" aria-hidden /></span>
                <div className="min-w-0 flex-1"><p className="truncate font-medium">{t.service_type}</p><p className="font-mono text-xs text-muted">{t.id.slice(0, 14)} / {timeAgo(t.created_at)}</p></div>
                <div className="text-right"><StatusBadge status={t.status} /><p className="num mt-1 text-xs text-muted"><Amount value={t.maximum_budget} currency={t.currency} /></p></div>
              </li>))}</ul>}
          </QueryBoundary>
        </Card>
        <Card>
          <div className="flex items-center justify-between"><h2 className="font-display font-semibold">Payment Flow</h2><span className="flex items-center gap-1.5 rounded-full bg-success/15 px-2.5 py-0.5 text-xs text-success"><Radio className="h-3 w-3" aria-hidden />Live</span></div>
          <PaymentFlow task={tasks.data?.items[0]} agents={agents.data?.items ?? []} />
        </Card>
      </section>


      <section className="grid gap-5 lg:grid-cols-3" aria-label="Wallet, verification and security">
        <Card>
          <h2 className="mb-3 font-display font-semibold">Recent transactions</h2>
          <QueryBoundary q={txs} isEmpty={(d) => d.items.length === 0} empty={<p className="py-6 text-center text-sm text-muted">No transactions yet.</p>}>
            {(d) => <ul className="grid gap-2" data-testid="recent-transactions">{d.items.slice(0, 5).map((t) => (
              <li key={t.id} className="glass-input flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs"><span className="min-w-0"><span className="block truncate">{t.transaction_type}</span><TxLink hash={t.transaction_hash} /></span><StatusBadge status={t.status} /></li>))}</ul>}
          </QueryBoundary>
        </Card>
        <Card>
          <h2 className="mb-3 font-display font-semibold">Wallet and verification</h2>
          <dl className="grid gap-3 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-muted">Wallet balance</dt><dd className="num font-semibold" data-testid="wallet-balance">{!wallet.isConnected ? "connect a wallet" : simulated ? "n/a (simulated chain)" : bal.isLoading ? "..." : bal.data ? `${(Number(bal.data.value) / 1e18).toFixed(4)} ${bal.data.symbol}` : "unavailable"}</dd></div>
            <div className="hairline" />
            <div className="flex justify-between"><dt className="text-muted">Pending verification</dt><dd className="num font-semibold text-amber-300" data-testid="pending-verification">{o ? (o.escrows.by_status.AWAITING_VERIFICATION ?? 0) : "-"}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Awaiting settlement</dt><dd className="num font-semibold">{o ? (o.escrows.by_status.SETTLEMENT_AUTHORIZED ?? 0) : "-"}</dd></div>
          </dl>
        </Card>
        <Card>
          <div className="mb-3 flex items-center justify-between"><h2 className="font-display font-semibold">Security events</h2><ShieldCheck className="h-4 w-4 text-cyan" aria-hidden /></div>
          <QueryBoundary q={audit} isEmpty={(d) => d.items.length === 0} empty={<p className="py-6 text-center text-sm text-muted">No events yet.</p>}>
            {(d) => <ul className="grid gap-2" data-testid="security-events">{d.items.filter((a) => /^(user|wallet|agent\.rotate|webhook)/.test(a.action)).slice(0, 5).map((a) => (
              <li key={a.id} className="glass-input flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs"><span className="font-mono">{a.action}</span><span className="text-muted">{timeAgo(a.created_at)}</span></li>))}</ul>}
          </QueryBoundary>
        </Card>
      </section>

      <section className="grid gap-5 lg:grid-cols-2" aria-label="Network and test assets"><NetworkPanel /><FaucetCard /></section>

      <section className="grid gap-5 lg:grid-cols-[1.2fr_1fr_1fr]">
        <Card><h2 className="mb-2 font-display font-semibold">Transaction Volume</h2><VolumeChart txs={txs.data?.items ?? []} /></Card>
        <Card>
          <h2 className="mb-3 font-display font-semibold">Supported Networks</h2>
          <ul className="grid gap-2 text-sm">
            <li className="flex items-center justify-between rounded-xl border border-cyan/40 bg-cyan/5 px-3 py-2.5"><span>Avalanche Fuji C-Chain</span><span className="text-xs text-success">supported (testnet)</span></li>
            {["Avalanche C-Chain mainnet", "Ethereum", "Arbitrum"].map((n) => <li key={n} className="glass-input flex items-center justify-between rounded-xl px-3 py-2.5 text-muted"><span>{n}</span><span className="text-xs">planned</span></li>)}
          </ul>
        </Card>
        <div className="glass relative overflow-hidden p-5">
          <div className="absolute inset-0 opacity-60" style={{ background: "url(/images/flow-violet.jpg) center/cover" }} aria-hidden />
          <div className="absolute inset-0 bg-gradient-to-br from-[#070A18]/30 to-[#070A18]/70" aria-hidden />
          <div className="relative">
            <h2 className="font-display text-xl font-bold">Build. Stream. Scale.</h2>
            <p className="mb-5 mt-2 text-sm text-slate-200">The payment rails for autonomous AI agents.</p>
            <Link href="/agents" className="btn-primary inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold text-white">Register an agent<ArrowRight className="h-4 w-4" aria-hidden /></Link>
            <p className="mt-4 text-xs text-slate-300" data-testid="event-count">{events.length} live events this session</p>
          </div>
        </div>
      </section>
    </div>
  );
}
