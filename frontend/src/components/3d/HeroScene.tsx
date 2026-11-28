"use client";
import { useRouter } from "next/navigation";
import { AgentNetwork } from "./AgentNetwork";
import { HeroNetwork } from "./HeroNetwork";
import type { NetNode } from "./types";

/** Illustrative agent modules for the landing page only (sample data: nothing here comes from an account).
 *  Three are "streaming" so a payment pulse travels along their link to the core. */
const SAMPLE: NetNode[] = [
  { id: "sample-research", name: "research agent", status: "active", category: "research", active: true },
  { id: "sample-trading", name: "trading agent", status: "active", category: "trading", active: false },
  { id: "sample-data", name: "data agent", status: "active", category: "data", active: true },
  { id: "sample-compute", name: "compute agent", status: "active", category: "compute", active: false },
  { id: "sample-verify", name: "verifier agent", status: "active", category: "verification", active: false },
  { id: "sample-buyer", name: "buyer agent", status: "active", category: "buyer", active: true },
];

/** Landing hero: the settlement core on its own, with six agent modules docked on a single orbit.
 *  One object, one accent colour, no labels. The static SVG (same idea, same description) is the no-WebGL fallback. */
export function HeroScene() {
  const router = useRouter();
  return <AgentNetwork nodes={SAMPLE} onSelect={() => router.push("/login")} variant="hero" className="h-[460px] sm:h-[540px]" fallback={<HeroNetwork />} label="3D model of the settlement core: a sealed glass canister holding a stack of machined blocks, ringed by sample agent modules" />;
}
