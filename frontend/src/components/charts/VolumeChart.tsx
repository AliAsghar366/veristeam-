"use client";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Tx } from "@/types/api";
import { volumeByDay } from "@/lib/volume";

export function VolumeChart({ txs, height = 200 }: { txs: Tx[]; height?: number }) {
  const data = volumeByDay(txs);
  if (data.length === 0) return <div className="grid place-items-center text-sm text-muted" style={{ height }}>No settled payments yet.</div>;
  return (
    <div style={{ height }} role="img" aria-label="Payment volume by day in ETH">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
          <defs><linearGradient id="vol" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8B5CF6" stopOpacity={0.6} /><stop offset="1" stopColor="#2563EB" stopOpacity={0} /></linearGradient></defs>
          <CartesianGrid stroke="#263449" vertical={false} /><XAxis dataKey="day" stroke="#94A3B8" fontSize={11} /><YAxis stroke="#94A3B8" fontSize={11} />
          <Tooltip contentStyle={{ background: "#151F35", border: "1px solid #263449", borderRadius: 12 }} formatter={(v) => [`${v} ETH`, "Volume"]} />
          <Area type="monotone" dataKey="eth" stroke="#A5B4FC" strokeWidth={2} fill="url(#vol)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
