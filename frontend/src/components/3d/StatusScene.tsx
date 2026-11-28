"use client";
import { Canvas } from "@react-three/fiber";
import { Environment, Float, PerformanceMonitor } from "@react-three/drei";
import { Suspense } from "react";
import { ShieldModel, VaultModel, type ShieldKind } from "./models";

export type Tone = "neutral" | "pending" | "good" | "bad" | "info" | "special";
const TONE: Record<Tone, string> = { neutral: "#94A3B8", pending: "#F59E0B", good: "#10B981", bad: "#EF4444", info: "#22D3EE", special: "#8B5CF6" };

/** Escrow vault: `locked` = door shut and bolted (funds held by the contract), unlocked = door swings open;
 *  `held` = the deposit is inside. The caption under the canvas, not the picture, is the source of truth. */
function Vault({ tone, locked, held }: { tone: Tone; locked: boolean; held: boolean }) {
  return (
    <Float speed={1.4} floatIntensity={0.3} rotationIntensity={0.1}>
      <group rotation={[0.2, -0.55, 0]} position={[locked ? 0.05 : 0.5, 0.05, 0]} scale={1.12}>
        <VaultModel color={TONE[tone]} locked={locked} held={held} />
      </group>
    </Float>
  );
}

/** Verification shield. Visual state mirrors the backend result only; it never implies verification on its own. */
function Shield({ tone, kind }: { tone: Tone; kind: ShieldKind }) {
  return (
    <Float speed={1.5} floatIntensity={0.4} rotationIntensity={0.15}>
      <group rotation={[0, -0.35, 0]} scale={0.95}><ShieldModel color={TONE[tone]} kind={kind} /></group>
    </Float>
  );
}

export default function StatusScene(p: { onGiveUp?: () => void; variant: "vault" | "shield"; tone: Tone; locked?: boolean; held?: boolean; kind?: ShieldKind }) {
  return (
    <Canvas camera={{ position: [0, 0.2, p.variant === "vault" ? 5.1 : 4.6], fov: 40 }} dpr={[1, 1.5]} gl={{ alpha: true, antialias: true }}>
      <PerformanceMonitor ms={250} iterations={6} bounds={(hz) => (hz > 90 ? [50, 90] : [24, 55])} onDecline={() => p.onGiveUp?.()} />
      <ambientLight intensity={0.35} /><directionalLight position={[3, 4, 5]} intensity={2.2} color="#FFFFFF" /><pointLight position={[-4, 1, 3]} intensity={30} color="#22D3EE" />
      <Suspense fallback={null}>
        <Environment files="/textures/warehouse.hdr" environmentIntensity={1.15} />
        {p.variant === "vault" ? <Vault tone={p.tone} locked={!!p.locked} held={!!p.held} /> : <Shield tone={p.tone} kind={p.kind ?? "other"} />}
      </Suspense>
    </Canvas>
  );
}
