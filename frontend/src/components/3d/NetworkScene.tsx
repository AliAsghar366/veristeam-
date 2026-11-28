"use client";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Billboard, ContactShadows, Environment, Html, OrbitControls, PerformanceMonitor } from "@react-three/drei";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { ACCENT, AgentModule, IndustrialMaterials, SettlementCore } from "./industrial";
import { AGENT_KINDS, AgentModel, agentKind } from "./models";
import type { NetNode } from "./types";

/** Status is the only thing colour encodes in this scene; everything else is steel, graphite and glass. */
const STATUS: Record<string, string> = { active: ACCENT, pending: "#F59E0B", suspended: "#EF4444", inactive: "#64748B" };
const STEEL_GLYPH = "#C6CDD8";
const HUB = new THREE.Vector3(0, 0.2, 0); // canister mid-height: where every agent links in

function Particle({ to }: { to: THREE.Vector3 }) {
  const ref = useRef<THREE.Mesh>(null);
  const t = useRef(Math.random());
  useFrame((_, d) => { t.current = (t.current + d * 0.35) % 1; ref.current?.position.lerpVectors(to, HUB, t.current); });
  return <mesh ref={ref}><sphereGeometry args={[0.035, 10, 10]} /><meshBasicMaterial color="#E6FBFF" /></mesh>;
}

/** One agent docked on the orbit. `bare` (landing page): just the steel module and its status lamp.
 *  Otherwise (dashboard): the module is the pad for that agent's category model, with its name underneath. */
function AgentNode({ node, pos, onSelect, bare, label }: { node: NetNode; pos: THREE.Vector3; onSelect: (id: string) => void; bare: boolean; label: boolean }) {
  const [hover, setHover] = useState(false);
  const color = node.disputed ? "#EF4444" : STATUS[node.status] ?? "#64748B";
  const kind = agentKind(node.category);
  const line = useMemo(() => new THREE.BufferGeometry().setFromPoints([HUB, pos]), [pos]);
  return (
    <group>
      <line><primitive object={line} attach="geometry" /><lineBasicMaterial color={node.active ? ACCENT : "#7B8798"} transparent opacity={node.active ? 0.7 : 0.28} /></line>
      {node.active && <Particle to={pos} />}
      <group position={pos} scale={hover ? 1.15 : 1} onPointerOver={(e) => { e.stopPropagation(); setHover(true); }} onPointerOut={() => setHover(false)} onClick={() => onSelect(node.id)}>
        <mesh visible={false} position={[0, bare ? 0 : 0.3, 0]}><sphereGeometry args={[0.5, 8, 8]} /></mesh>
        <AgentModule color={color} lit={node.status === "active" || !!node.disputed} />
        {!bare && <Billboard position={[0, 0.52, 0]}><group scale={0.82}><AgentModel kind={kind} color={STEEL_GLYPH} /></group></Billboard>}
        {(hover || label) && (
          <Html position={[0, hover ? (bare ? 0.55 : 1.15) : -0.34, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: "none" }}>
            {hover
              ? <div className="glass glass-strong whitespace-nowrap rounded-xl px-3 py-2 text-xs"><b className="font-semibold">{node.name}</b><br /><span className="font-mono text-muted">{AGENT_KINDS[kind].label} / {node.status}{node.active ? " / streaming" : ""}</span></div>
              : <div className="whitespace-nowrap rounded-md border border-white/15 bg-[#0A0D16]/80 px-2 py-0.5 font-mono text-[10px] leading-4 text-slate-200">{node.name}</div>}
          </Html>
        )}
      </group>
    </group>
  );
}

/** Agents sit on one orbit around the core. The radius follows the canvas aspect ratio so nothing is clipped in a narrow
 *  panel. On the landing page they share one level plane (a clean ring); on the dashboard alternate ones are raised so
 *  neighbouring name labels never collide. */
function Agents({ nodes, onSelect, bare, label }: { nodes: NetNode[]; onSelect: (id: string) => void; bare: boolean; label: boolean }) {
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));
  const r = THREE.MathUtils.clamp(2.3 * aspect, 2.25, 2.75);
  const positions = useMemo(() => nodes.map((_, i) => {
    const a = (i / Math.max(nodes.length, 1)) * Math.PI * 2 + 0.5;
    return new THREE.Vector3(Math.cos(a) * r, bare ? HUB.y : -0.15 + (i % 2) * 0.85, Math.sin(a) * r);
  }), [nodes, r, bare]);
  return (
    <>
      {bare && nodes.length > 0 && <mesh position={HUB} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[r, 0.006, 6, 160]} /><meshBasicMaterial color="#8E99AB" transparent opacity={0.35} /></mesh>}
      {nodes.map((n, i) => <AgentNode key={n.id} node={n} pos={positions[i]} onSelect={onSelect} bare={bare} label={label} />)}
    </>
  );
}

export default function NetworkScene({ nodes, onSelect, reducedMotion, variant = "network", labels, onGiveUp }: { nodes: NetNode[]; onSelect: (id: string) => void; reducedMotion: boolean; variant?: "hero" | "network"; labels?: boolean; onGiveUp?: () => void }) {
  const [q, setQ] = useState(2);
  const bare = variant === "hero";
  useEffect(() => { if (q === 0) onGiveUp?.(); }, [q, onGiveUp]); // quality exhausted: hand over to the static fallback
  return (
    <Canvas camera={{ position: [0, 2.5, 8.6], fov: 38 }} dpr={[1, q >= 2 ? 1.25 : 1]} gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}>
      {/* Step quality down only when frames are really being dropped. The default lower bound (40 fps on a 60 Hz screen) also
          fires on machines that are simply capped at 30 fps (battery saver, remote desktop), which would switch 3D off for them. */}
      <PerformanceMonitor ms={250} iterations={6} bounds={(hz) => (hz > 90 ? [50, 90] : [24, 55])} onDecline={() => setQ((v) => Math.max(0, v - 1))} />
      {/* neutral key light, a cool rim from behind, and the warehouse HDRI for the reflections that make metal read as metal */}
      <ambientLight intensity={0.25} />
      <directionalLight position={[4, 6, 5]} intensity={2.4} color="#FFFFFF" />
      <pointLight position={[-4.5, 2.5, -4]} intensity={45} color={ACCENT} />
      <Suspense fallback={null}>
        <Environment files="/textures/warehouse.hdr" environmentIntensity={1.1} />
        <IndustrialMaterials>
          <SettlementCore q={q} animate={!reducedMotion} />
          <Agents nodes={nodes} onSelect={onSelect} bare={bare} label={labels ?? (!bare && nodes.length <= 6)} />
        </IndustrialMaterials>
        {q >= 2 && <ContactShadows position={[0, -1.14, 0]} opacity={0.55} scale={9} blur={2.4} far={3} color="#000000" />}
      </Suspense>
      <OrbitControls target={[0, 0.15, 0]} enablePan={false} enableZoom={false} minPolarAngle={Math.PI / 3.2} maxPolarAngle={Math.PI / 2.15} autoRotate={!reducedMotion} autoRotateSpeed={0.4} />
    </Canvas>
  );
}
