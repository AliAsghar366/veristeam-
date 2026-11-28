"use client";
import { useRouter } from "next/navigation";
import { AgentNetwork } from "./AgentNetwork";
import { HeroNetwork } from "./HeroNetwork";
import type { NetNode } from "./types";

/** Illustrative agents for the landing page only (clearly sample data: nothing here comes from an account).
 *  One per category so every agent model is on show; two are "streaming" so payment particles flow to the core. */
const SAMPLE: NetNode[] = [
  { id: "sample-research", name: "research agent", status: "active", category: "research", active: true },
  { id: "sample-trading", name: "trading agent", status: "active", category: "trading", active: false },
  { id: "sample-data", name: "data agent", status: "active", category: "data", active: true },
  { id: "sample-compute", name: "compute agent", status: "active", category: "compute", active: false },
  { id: "sample-verify", name: "verifier agent", status: "active", category: "verification", active: false },
  { id: "sample-buyer", name: "buyer agent", status: "active", category: "buyer", active: true },
];

/** Landing hero: a network of agents connected to the central blockchain core, with the robot mascot.
 *  The static SVG (same picture, same description) is the no-WebGL fallback. */
export function HeroScene() {
  const router = useRouter();
  return <AgentNetwork nodes={SAMPLE} onSelect={() => router.push("/login")} className="h-[460px] sm:h-[520px]" fallback={<HeroNetwork />} label="3D network of sample agents connected to a central blockchain core" />;
}
