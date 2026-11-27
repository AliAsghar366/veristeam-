"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { Lock, ShieldCheck } from "lucide-react";
import { usePrefs } from "@/stores/prefs";
import type { Tone } from "./StatusScene";

const StatusScene = dynamic(() => import("./StatusScene"), { ssr: false, loading: () => <div className="h-full w-full animate-pulse rounded-2xl bg-white/5" /> });
const supports = () => { try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; } };

type Props = { variant: "vault" | "shield"; tone: Tone; label: string; locked?: boolean; held?: boolean; kind?: "pending" | "verified" | "rejected" | "other" };

/** Small 3D status visual with a text caption (the caption, not the picture, is the source of truth) and a static fallback. */
export function StatusVisual(p: Props) {
  const [ok, setOk] = useState<boolean | null>(null);
  const [vis, setVis] = useState(true);
  const host = useRef<HTMLDivElement>(null);
  const prefs = usePrefs();
  useEffect(() => { setOk(supports()); }, []);
  useEffect(() => { if (!host.current) return; const io = new IntersectionObserver(([e]) => setVis(e.isIntersecting)); io.observe(host.current); return () => io.disconnect(); }, []);
  const Icon = p.variant === "vault" ? Lock : ShieldCheck;
  return (
    <div ref={host} className="flex flex-col items-center" data-testid={`${p.variant}-visual`} data-mode={ok === null ? "pending" : ok ? "3d" : "static"}>
      <div className="h-44 w-full" role={ok && !prefs.reduce3d ? "img" : undefined} aria-label={ok && !prefs.reduce3d ? (p.variant === "vault" ? "Escrow vault visual" : "Verification shield visual") : undefined}>
        {ok && vis && !prefs.reduce3d && <StatusScene {...p} onGiveUp={() => setOk(false)} />}
        {(ok === false || prefs.reduce3d) && <div className="grid h-full place-items-center"><span className="icon-chip h-16 w-16 rounded-2xl"><Icon className="h-8 w-8 text-cyan" aria-hidden /></span></div>}
      </div>
      <p className="mt-1 font-mono text-xs text-muted">{p.label}</p>
    </div>
  );
}
