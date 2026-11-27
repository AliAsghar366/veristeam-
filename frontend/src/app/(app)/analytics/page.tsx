"use client";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { VolumeChart } from "@/components/charts/VolumeChart";
import { Card, PageHeader, QueryBoundary, Select } from "@/components/ui";
import { useEscrows, useMyAgents, useStreams, useTasks, useTransactions } from "@/hooks/queries";

const COLORS = ["#6366F1", "#22D3EE", "#8B5CF6", "#10B981", "#F59E0B", "#EF4444", "#94A3B8"];
const tip = { contentStyle: { background: "rgba(16,23,51,.95)", border: "1px solid rgba(255,255,255,.14)", borderRadius: 12 } };
const RANGES: Record<string, number> = { "7": 7, "30": 30, "90": 90, all: Infinity };
const Empty = ({ label }: { label: string }) => <div className="grid h-[200px] place-items-center text-sm text-muted">{label}</div>;
const eth = (v: string) => Number(v);

export default function AnalyticsPage() {
  const tasksQ = useTasks();
  const escQ = useEscrows();
  const txQ = useTransactions();
  const streamsQ = useStreams();
  const agentsQ = useMyAgents();
  const [range, setRange] = useState("30");
  const [agent, setAgent] = useState("");

  const d = useMemo(() => {
    const since = RANGES[range] === Infinity ? 0 : Date.now() - RANGES[range] * 86400_000;
    const inRange = (iso: string) => new Date(iso).getTime() >= since;
    const tasks = (tasksQ.data?.items ?? []).filter((t) => inRange(t.created_at) && (!agent || t.payer_agent_id === agent || t.provider_agent_id === agent));
    const taskIds = new Set(tasks.map((t) => t.id));
    const escrows = (escQ.data?.items ?? []).filter((e) => taskIds.has(e.task_id));
    const escIds = new Set(escrows.map((e) => e.id));
    const txs = (txQ.data?.items ?? []).filter((t) => inRange(t.created_at) && (!t.escrow_id || escIds.has(t.escrow_id)) && (!agent || !!t.escrow_id));
    const streams = (streamsQ.data?.items ?? []).filter((s) => escIds.has(s.escrow_id));
    const released = escrows.reduce((a, e) => a + eth(e.released_amount), 0);
    const refunded = escrows.reduce((a, e) => a + eth(e.refunded_amount), 0);
    const locked = escrows.filter((e) => ["FUNDED", "TASK_IN_PROGRESS", "AWAITING_VERIFICATION", "VERIFIED", "SETTLEMENT_AUTHORIZED", "REJECTED", "DISPUTED"].includes(e.status)).reduce((a, e) => a + eth(e.deposit_amount) - eth(e.released_amount) - eth(e.refunded_amount), 0);
    const judged = tasks.filter((t) => ["verified", "settled", "resolved", "rejected", "disputed", "refunded"].includes(t.status) && t.verification_id);
    const ok = judged.filter((t) => ["verified", "settled", "resolved"].includes(t.status)).length;
    const finished = escrows.filter((e) => ["RELEASED", "REFUNDED", "RESOLUTION", "CANCELLED"].includes(e.status));
    const successEsc = escrows.filter((e) => e.status === "RELEASED").length;
    const times = escrows.filter((e) => e.status === "RELEASED").map((e) => { const t = tasks.find((x) => x.id === e.task_id); return t?.completed_at ? (new Date(e.updated_at).getTime() - new Date(t.completed_at).getTime()) / 1000 : null; }).filter((x): x is number => x !== null);
    const mine = agentsQ.data?.items ?? [];
    return {
      tasks, escrows, txs, streams, released, refunded, locked,
      successRate: judged.length ? Math.round((ok / judged.length) * 100) : null, judged: judged.length, ok,
      disputeRate: tasks.length ? Math.round((tasks.filter((t) => ["disputed", "resolved"].includes(t.status)).length / tasks.length) * 100) : null,
      escrowPerf: finished.length ? Math.round((successEsc / finished.length) * 100) : null,
      avgSettle: times.length ? times.reduce((a, b) => a + b, 0) / times.length : null,
      distribution: [{ name: "Released", value: released }, { name: "Refunded", value: refunded }, { name: "Locked", value: locked }].filter((x) => x.value > 0),
      activity: mine.map((a) => ({ name: a.name, tasks: tasks.filter((t) => t.payer_agent_id === a.id || t.provider_agent_id === a.id).length })),
      streamData: streams.map((s) => ({ id: s.id.slice(5, 11), consumed: eth(s.consumed_amount), settled: eth(s.settled_amount) })),
      statusData: Object.entries(escrows.reduce<Record<string, number>>((m, e) => ({ ...m, [e.status]: (m[e.status] ?? 0) + 1 }), {})).map(([name, value]) => ({ name, value })),
    };
  }, [tasksQ.data, escQ.data, txQ.data, streamsQ.data, agentsQ.data, range, agent]);

  return (
    <>
      <PageHeader title="Analytics" subtitle="Computed in the browser from your persisted records returned by the API." actions={
        <><Select aria-label="Date range" value={range} onChange={(e) => setRange(e.target.value)} className="w-40"><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="all">All time</option></Select>
          <Select aria-label="Agent filter" value={agent} onChange={(e) => setAgent(e.target.value)} className="w-48"><option value="">All agents</option>{agentsQ.data?.items.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></>} />
      <QueryBoundary q={tasksQ}>
        {() => (
          <div className="grid gap-5 lg:grid-cols-2">
            <Card><h2 className="mb-3 font-display font-semibold">Transaction volume (native currency / day)</h2><VolumeChart txs={d.txs} /></Card>
            <Card><h2 className="mb-3 font-display font-semibold">Payment distribution (native currency)</h2>
              {d.distribution.length === 0 ? <Empty label="No funded escrows in this range." /> : <div className="h-[200px]" role="img" aria-label="Payment distribution"><ResponsiveContainer><PieChart><Pie data={d.distribution} dataKey="value" nameKey="name" innerRadius={45} outerRadius={80}>{d.distribution.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip {...tip} /></PieChart></ResponsiveContainer></div>}
              <p className="mt-2 text-xs text-muted">Released {d.released} / Refunded {d.refunded} / Locked {d.locked} (sum of numeric amounts across the selected escrows; token escrows use their own units)</p></Card>
            <Card><h2 className="mb-3 font-display font-semibold">Active agents (tasks per agent)</h2>
              {d.activity.length === 0 ? <Empty label="No agents yet." /> : <div className="h-[200px]"><ResponsiveContainer><BarChart data={d.activity}><CartesianGrid stroke="rgba(255,255,255,.08)" vertical={false} /><XAxis dataKey="name" stroke="#94A3B8" fontSize={11} /><YAxis allowDecimals={false} stroke="#94A3B8" fontSize={11} /><Tooltip {...tip} /><Bar dataKey="tasks" fill="#6366F1" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></div>}</Card>
            <Card><h2 className="mb-3 font-display font-semibold">Escrow performance</h2>
              {d.statusData.length === 0 ? <Empty label="No escrows in this range." /> : <div className="h-[200px]"><ResponsiveContainer><BarChart data={d.statusData}><CartesianGrid stroke="rgba(255,255,255,.08)" vertical={false} /><XAxis dataKey="name" stroke="#94A3B8" fontSize={10} /><YAxis allowDecimals={false} stroke="#94A3B8" fontSize={11} /><Tooltip {...tip} /><Bar dataKey="value" fill="#22D3EE" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></div>}
              <p className="mt-2 text-xs text-muted">Escrows that finished as released: <span data-testid="escrow-perf">{d.escrowPerf === null ? "n/a" : `${d.escrowPerf}%`}</span></p></Card>
            <Card><h2 className="mb-3 font-display font-semibold">Stream consumption (native currency)</h2>
              {d.streamData.length === 0 ? <Empty label="No streams in this range." /> : <div className="h-[200px]"><ResponsiveContainer><BarChart data={d.streamData}><CartesianGrid stroke="rgba(255,255,255,.08)" vertical={false} /><XAxis dataKey="id" stroke="#94A3B8" fontSize={11} /><YAxis stroke="#94A3B8" fontSize={11} /><Tooltip {...tip} /><Bar dataKey="consumed" fill="#8B5CF6" radius={[6, 6, 0, 0]} /><Bar dataKey="settled" fill="#22D3EE" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></div>}</Card>
            <Card><h2 className="mb-3 font-display font-semibold">Verification, disputes and settlement time</h2>
              <dl className="grid grid-cols-2 gap-4 text-sm">
                <div><dt className="text-muted">Verification success</dt><dd className="num font-display text-2xl font-bold text-success" data-testid="success-rate">{d.successRate === null ? "n/a" : `${d.successRate}%`}</dd></div>
                <div><dt className="text-muted">Verified / judged</dt><dd className="num font-display text-2xl font-bold">{d.ok} / {d.judged}</dd></div>
                <div><dt className="text-muted">Dispute rate</dt><dd className="num font-display text-2xl font-bold text-amber-300">{d.disputeRate === null ? "n/a" : `${d.disputeRate}%`}</dd></div>
                <div><dt className="text-muted">Avg settlement time</dt><dd className="num font-display text-2xl font-bold" data-testid="avg-settle">{d.avgSettle === null ? "n/a" : `${d.avgSettle.toFixed(1)} s`}</dd></div>
              </dl></Card>
          </div>
        )}
      </QueryBoundary>
    </>
  );
}
