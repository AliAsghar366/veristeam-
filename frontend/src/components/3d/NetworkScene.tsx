"use client";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Billboard, ContactShadows, Environment, Float, Html, OrbitControls, PerformanceMonitor, useAnimations, useGLTF } from "@react-three/drei";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { AGENT_KINDS, AgentModel, BlockchainCore, agentKind } from "./models";
import type { NetNode } from "./types";

const COLOR: Record<string, string> = { active: "#6366F1", pending: "#F59E0B", suspended: "#EF4444", inactive: "#64748B" };
const CORE = new THREE.Vector3(0, 0.55, 0);

function Podium() {
  return (
    <group position={[0, -0.95, 0]}>
      <mesh><cylinderGeometry args={[1.5, 1.75, 0.22, 64]} /><meshPhysicalMaterial color="#0A0F2C" emissive="#312E81" emissiveIntensity={0.25} metalness={0.9} roughness={0.35} clearcoat={1} clearcoatRoughness={0.2} envMapIntensity={0.3} /></mesh>
      {[1.95, 2.45, 3.0].map((r, i) => (
        <mesh key={r} position={[0, 0.02 - i * 0.02, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[r, 0.018, 8, 96]} /><meshBasicMaterial color={i === 1 ? "#A78BFA" : "#38BDF8"} transparent opacity={0.75 - i * 0.2} /></mesh>
      ))}
    </group>
  );
}

function Robot({ position }: { position: [number, number, number] }) {
  const group = useRef<THREE.Group>(null);
  const { scene, animations } = useGLTF("/models/robot.glb");
  const { actions } = useAnimations(animations, group);
  useEffect(() => {
    const a = actions["Idle"] ?? actions["Standing"];
    a?.reset().fadeIn(0.4).play();
    const t = setInterval(() => { actions["Wave"]?.reset().setLoop(THREE.LoopOnce, 1).play(); }, 6000);
    return () => { clearInterval(t); a?.fadeOut(0.2); };
  }, [actions]);
  return <group ref={group} position={position} scale={0.29} rotation={[0, -0.6, 0]}><primitive object={scene} /></group>;
}

function Particle({ to, color }: { to: THREE.Vector3; color: string }) {
  const ref = useRef<THREE.Mesh>(null);
  const t = useRef(Math.random());
  useFrame((_, d) => { t.current = (t.current + d * 0.4) % 1; ref.current?.position.set(to.x * t.current, to.y * t.current + 0.55 * (1 - t.current), to.z * t.current); });
  return <mesh ref={ref}><sphereGeometry args={[0.06, 12, 12]} /><meshBasicMaterial color={color} /></mesh>;
}

/** One agent: a recognisable model for its category (see models.tsx), a status ring, and a link to the blockchain core.
 *  Billboarded so the model always faces the viewer while the scene orbits. */
function AgentNode({ node, pos, onSelect, label }: { node: NetNode; pos: THREE.Vector3; onSelect: (id: string) => void; label: boolean }) {
  const [hover, setHover] = useState(false);
  const color = node.disputed ? "#EF4444" : COLOR[node.status] ?? "#64748B";
  const kind = agentKind(node.category);
  const line = useMemo(() => new THREE.BufferGeometry().setFromPoints([CORE, pos]), [pos]);
  return (
    <group>
      <line><primitive object={line} attach="geometry" /><lineBasicMaterial color={node.active ? "#67E8F9" : "#475569"} transparent opacity={node.active ? 0.95 : 0.5} /></line>
      {node.active && <><Particle to={pos} color="#67E8F9" /><Particle to={pos} color="#C4B5FD" /></>}
      <Float speed={2} floatIntensity={0.4}>
        <group position={pos}>
          <Billboard>
            <group scale={hover ? 1.5 : 1.2} onPointerOver={(e) => { e.stopPropagation(); setHover(true); }} onPointerOut={() => setHover(false)} onClick={() => onSelect(node.id)}>
              <mesh visible={false}><sphereGeometry args={[0.5, 8, 8]} /></mesh>
              <AgentModel kind={kind} color={color} />
            </group>
          </Billboard>
          <mesh position={[0, -0.58, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.34, 0.018, 8, 40]} /><meshBasicMaterial color={color} transparent opacity={0.9} /></mesh>
          {(hover || label) && (
            <Html position={[0, hover ? 0.8 : -0.72, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: "none" }}>
              {hover
                ? <div className="glass glass-strong whitespace-nowrap rounded-xl px-3 py-2 text-xs"><b className="font-semibold">{node.name}</b><br /><span className="font-mono text-muted">{AGENT_KINDS[kind].label} / {node.status}{node.active ? " / streaming" : ""}</span></div>
                : <div className="whitespace-nowrap rounded-full border border-white/15 bg-[#0B1026]/75 px-2 py-0.5 font-mono text-[10px] leading-4 text-slate-200">{node.name}</div>}
            </Html>
          )}
        </group>
      </Float>
    </group>
  );
}

/** Lays the agents out on a ring around the core. The ring radius follows the canvas aspect ratio so nothing is clipped
 *  in a narrow panel (dashboard) and the space is used in a wide one (landing hero). Heights alternate above the mascot. */
function Agents({ nodes, onSelect, label }: { nodes: NetNode[]; onSelect: (id: string) => void; label: boolean }) {
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));
  const positions = useMemo(() => nodes.map((_, i) => {
    const a = (i / Math.max(nodes.length, 1)) * Math.PI * 2 + 0.4;
    const r = THREE.MathUtils.clamp(2.45 * aspect, 2.0, 2.8) + (i % 2) * 0.3;
    return new THREE.Vector3(Math.cos(a) * r, 0.5 + ((i * 2) % 3) * 0.62, Math.sin(a) * r * 0.8);
  }), [nodes, aspect]);
  return <>{nodes.map((n, i) => <AgentNode key={n.id} node={n} pos={positions[i]} onSelect={onSelect} label={label} />)}</>;
}

export default function NetworkScene({ nodes, onSelect, reducedMotion, showRobot = true, labels, onGiveUp }: { nodes: NetNode[]; onSelect: (id: string) => void; reducedMotion: boolean; showRobot?: boolean; labels?: boolean; onGiveUp?: () => void }) {
  const [q, setQ] = useState(2);
  return (
    <Canvas camera={{ position: [0, 1.9, 8.4], fov: 42 }} dpr={[1, q >= 2 ? 1.25 : 1]} gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}>
      <PerformanceMonitor ms={250} iterations={6} onDecline={() => setQ((v) => { if (v <= 1) onGiveUp?.(); return Math.max(0, v - 1); })} />
      <ambientLight intensity={0.35} />
      <pointLight position={[4, 5, 4]} intensity={60} color="#67E8F9" />
      <pointLight position={[-5, 2, -3]} intensity={50} color="#A78BFA" />
      <Suspense fallback={null}>
        <Environment files="/textures/studio.hdr" environmentIntensity={1.5} />
        <Float speed={1.6} rotationIntensity={0.15} floatIntensity={0.5}><group position={CORE}><BlockchainCore q={q} animate={!reducedMotion} /></group></Float>
        <Podium />
        {showRobot && <Robot position={[1.25, -0.85, 1.9]} />}
        <Agents nodes={nodes} onSelect={onSelect} label={labels ?? nodes.length <= 6} />
        {q >= 2 && <ContactShadows position={[0, -1.2, 0]} opacity={0.5} scale={9} blur={2.6} far={3} color="#1E1B4B" />}
      </Suspense>
      <OrbitControls enablePan={false} enableZoom={false} minPolarAngle={Math.PI / 3} maxPolarAngle={Math.PI / 2.1} autoRotate={!reducedMotion} autoRotateSpeed={0.5} />
    </Canvas>
  );
}

useGLTF.preload("/models/robot.glb");
