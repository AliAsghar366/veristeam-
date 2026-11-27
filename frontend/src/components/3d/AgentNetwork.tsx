"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { NetNode } from "./types";

const NetworkScene = dynamic(() => import("./NetworkScene"), { ssr: false, loading: () => <div className="h-full w-full animate-pulse" /> });

function webglSupported(): boolean {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; }
}

/** Static, accessible fallback: same information, no WebGL. Also shown for reduced-motion users who opt out of 3D. */
function StaticNetwork({ nodes, onSelect }: { nodes: NetNode[]; onSelect: (id: string) => void }) {
  return (
    <div data-testid="network-fallback" className="grid h-full content-center gap-2 p-4">
      <p className="text-xs text-muted">3D view unavailable — showing a list of agents.</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {nodes.length === 0 && <li className="text-sm text-muted">No agents yet.</li>}
        {nodes.slice(0, 8).map((n) => (
          <li key={n.id}><button onClick={() => onSelect(n.id)} className="flex w-full items-center justify-between rounded-xl border border-border bg-bg px-3 py-2 text-left text-sm hover:border-cyan/50">
            <span>{n.name}</span><span className="font-mono text-xs text-muted">{n.status}{n.active ? " · streaming" : ""}</span></button></li>
        ))}
      </ul>
    </div>
  );
}

export function AgentNetwork({ nodes, onSelect }: { nodes: NetNode[]; onSelect: (id: string) => void }) {
  const [mode, setMode] = useState<"pending" | "3d" | "static">("pending");
  const [visible, setVisible] = useState(true);
  const [reduced, setReduced] = useState(false);
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    setMode(webglSupported() ? "3d" : "static");
  }, []);
  // render only while on screen: no GPU work for inactive/scrolled-away views
  useEffect(() => {
    if (!host.current) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    io.observe(host.current);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={host} className="relative h-[340px] w-full overflow-hidden rounded-2xl" data-testid="agent-network" data-mode={mode}>
      {mode === "3d" && visible && <NetworkScene nodes={nodes} onSelect={onSelect} reducedMotion={reduced} />}
      {mode === "static" && <StaticNetwork nodes={nodes} onSelect={onSelect} />}
    </div>
  );
}
