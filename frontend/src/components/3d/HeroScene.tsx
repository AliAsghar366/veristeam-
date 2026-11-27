"use client";
import { AgentNetwork } from "./AgentNetwork";
import { HeroNetwork } from "./HeroNetwork";

/** Landing hero: the glass crystal and robot mascot, with the static SVG as the no-WebGL fallback. */
export function HeroScene() {
  return <AgentNetwork nodes={[]} onSelect={() => {}} className="h-[460px] sm:h-[520px]" fallback={<HeroNetwork />} />;
}
