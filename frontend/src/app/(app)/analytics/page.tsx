"use client";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { VolumeChart } from "@/components/charts/VolumeChart";
import { Card, PageHeader, QueryBoundary } from "@/components/ui";
import { useMyAgents, useOverview, useStreams, useTasks, useTransactions } from "@/hooks/queries";

const COLORS = ["#2563EB", "#22D3EE", "#8B5CF6", "#10B981", "#F59E0B", "#EF4444", "#94A3B8"];
const tip = { contentStyle: { background: "#151F35", border: "1px solid #263449", borderRadius: 12 } };

function Empty({ label }: { label: string }) { return <div className="grid h-[200px] place-items-center text-sm text-muted">{label}</div>; }

export default function AnalyticsPage() {
  const overview = useOverview();
  const txs = useTransactions();
  const streams = useStreams();
  const tasks = useTasks();
  const agents = useMyAgents();
  return (
    <>
      <PageHeader title="Analytics" subtitle="All figures are computed by the backend from your resources." />
      <QueryBoundary q={overview}>
        {(o) => {
          const esc = Object.entries(o.escrows.by_status).map(([name, value]) => ({ name, value }));
          const total = o.verifications.verified + o.verifications.rejected;
          const disputes = o.tasks.by_status.disputed ?? 0;
          const streamData = (streams.data?.items ?? []).map((s) => ({ id: s.id.slice(5, 11), consumed: Number(s.consumed_amount), settled: Number(s.settled_amount) }));
          const activity = (agents.data?.items ?? []).map((a) => ({ name: a.name, tasks: (tasks.data?.items ?? []).filter((t) => t.payer_agent_id === a.id || t.provider_agent_id === a.id).length }));
          return (
            <div className="grid gap-5 lg:grid-cols-2">
              <Card className="panel"><h2 className="mb-3 font-semibold">Payment volume (ETH / day)</h2><VolumeChart txs={txs.data?.items ?? []} /></Card>
              <Card className="panel"><h2 className="mb-3 font-semibold">Escrow utilization</h2>
                {esc.length === 0 ? <Empty label="No escrows yet." /> : <div className="h-[200px]" role="img" aria-label="Escrows by status"><ResponsiveContainer><PieChart><Pie data={esc} dataKey="value" nameKey="name" innerRadius={45} outerRadius={80}>{esc.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip {...tip} /></PieChart></ResponsiveContainer></div>}
                <p className="mt-2 text-xs text-muted">Locked {o.escrows.locked} · Released {o.escrows.released} · Refunded {o.escrows.refunded} {o.currency}</p></Card>
              <Card className="panel"><h2 className="mb-3 font-semibold">Agent activity (tasks)</h2>
                {activity.length === 0 ? <Empty label="No agents yet." /> : <div className="h-[200px]"><ResponsiveContainer><BarChart data={activity}><CartesianGrid stroke="#263449" vertical={false} /><XAxis dataKey="name" stroke="#94A3B8" fontSize={11} /><YAxis allowDecimals={false} stroke="#94A3B8" fontSize={11} /><Tooltip {...tip} /><Bar dataKey="tasks" fill="#2563EB" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></div>}</Card>
              <Card className="panel"><h2 className="mb-3 font-semibold">Stream consumption (ETH)</h2>
                {streamData.length === 0 ? <Empty label="No streams yet." /> : <div className="h-[200px]"><ResponsiveContainer><BarChart data={streamData}><CartesianGrid stroke="#263449" vertical={false} /><XAxis dataKey="id" stroke="#94A3B8" fontSize={11} /><YAxis stroke="#94A3B8" fontSize={11} /><Tooltip {...tip} /><Bar dataKey="consumed" fill="#8B5CF6" radius={[6, 6, 0, 0]} /><Bar dataKey="settled" fill="#22D3EE" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></div>}</Card>
              <Card className="panel lg:col-span-2"><h2 className="mb-3 font-semibold">Verification &amp; disputes</h2>
                <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                  <div><dt className="text-muted">Success rate</dt><dd className="num text-2xl font-bold text-success" data-testid="success-rate">{o.verifications.success_rate === null ? "—" : `${Math.round(o.verifications.success_rate * 100)}%`}</dd></div>
                  <div><dt className="text-muted">Verified</dt><dd className="num text-2xl font-bold">{o.verifications.verified}</dd></div>
                  <div><dt className="text-muted">Rejected</dt><dd className="num text-2xl font-bold text-danger">{o.verifications.rejected}</dd></div>
                  <div><dt className="text-muted">Dispute rate</dt><dd className="num text-2xl font-bold text-warning">{o.tasks.total ? `${Math.round((disputes / o.tasks.total) * 100)}%` : "—"}</dd></div>
                </dl><p className="mt-2 text-xs text-muted">{total} verification(s) completed.</p></Card>
            </div>
          );
        }}
      </QueryBoundary>
    </>
  );
}
