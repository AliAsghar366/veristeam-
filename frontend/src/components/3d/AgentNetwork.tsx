"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Bot } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePrefs } from "@/stores/prefs";
import { AGENT_KINDS, agentKind } from "./kinds";
import type { NetNode } from "./types";

const NetworkScene = dynamic(() => import("./NetworkScene"), { ssr: false, loading: () => <div className="h-full w-full animate-pulse rounded-3xl bg-white/5" /> });

function webglSupported(): boolean {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; }
}

/** Static, accessible fallback: same information, no WebGL. */
function StaticNetwork({ nodes, onSelect }: { nodes: NetNode[]; onSelect: (id: string) => void }) {
  return (
    <div data-testid="network-fallback" className="grid h-full content-center gap-3 p-4">
      <p className="text-xs text-muted">3D view unavailable. Showing your agents as a list.</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {nodes.length === 0 && <li className="text-sm text-muted">No agents yet.</li>}
        {nodes.slice(0, 8).map((n) => (
          <li key={n.id}>
            <button onClick={() => onSelect(n.id)} className="glass glass-interactive flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm">
              <span className="icon-chip h-8 w-8"><Bot className="h-4 w-4" aria-hidden /></span>
              <span className="min-w-0 flex-1 truncate">{n.name}</span>
              <span className="font-mono text-xs text-muted">{AGENT_KINDS[agentKind(n.category)].label} / {n.status}{n.active ? " / streaming" : ""}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AgentNetwork({ nodes, onSelect, className, showRobot = true, fallback, label }: { nodes: NetNode[]; onSelect: (id: string) => void; className?: string; showRobot?: boolean; fallback?: ReactNode; label?: string }) {
  const [mode, setMode] = useState<"pending" | "3d" | "static">("pending");
  const [visible, setVisible] = useState(true);
  const [reduced, setReduced] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const prefs = usePrefs();

  useEffect(() => {
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    setMode(webglSupported() ? "3d" : "static");
  }, []);
  // render only while on screen: no GPU work for scrolled-away views
  useEffect(() => {
    if (!host.current) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    io.observe(host.current);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={host} className={cn("relative h-[380px] w-full overflow-hidden rounded-3xl", className)} data-testid="agent-network" data-mode={mode} role={mode === "3d" ? "img" : undefined} aria-label={mode === "3d" ? (label ?? "3D visualization of your agent network around the blockchain core") : undefined} style={{ WebkitMaskImage: "radial-gradient(ellipse 72% 78% at 50% 52%, #000 55%, transparent 100%)", maskImage: "radial-gradient(ellipse 72% 78% at 50% 52%, #000 55%, transparent 100%)" }}>
      {mode === "3d" && visible && !prefs.reduce3d && <NetworkScene nodes={nodes} onSelect={onSelect} reducedMotion={reduced} showRobot={showRobot} onGiveUp={() => setMode("static")} />}
      {(mode === "static" || (mode === "3d" && prefs.reduce3d)) && (fallback ? <div data-testid="network-fallback" className="grid h-full place-items-center">{fallback}</div> : <StaticNetwork nodes={nodes} onSelect={onSelect} />)}
    </div>
  );
}
