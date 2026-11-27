"use client";
import { Canvas, useFrame } from "@react-three/fiber";
import { ContactShadows, Environment, Float, Html, MeshTransmissionMaterial, OrbitControls, PerformanceMonitor, useAnimations, useGLTF } from "@react-three/drei";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { NetNode } from "./types";

const COLOR: Record<string, string> = { active: "#6366F1", pending: "#F59E0B", suspended: "#EF4444", inactive: "#64748B" };

/** quality 2 = full glass transmission; 1 = cheap physical material (no extra render passes); 0 = caller falls back to static. */
function Glass({ q, color, attenuation, bg, thickness = 0.5, resolution = 256, samples = 3 }: { q: number; color: string; attenuation: string; bg: string; thickness?: number; resolution?: number; samples?: number }) {
  if (q >= 2) return <MeshTransmissionMaterial samples={samples} resolution={resolution} thickness={thickness} chromaticAberration={0.2} roughness={0.06} color={color} attenuationColor={attenuation} attenuationDistance={1.2} background={new THREE.Color(bg)} />;
  return <meshPhysicalMaterial color={attenuation} roughness={0.12} metalness={0.1} clearcoat={1} transparent opacity={0.78} emissive={attenuation} emissiveIntensity={0.25} />;
}

function Crystal({ q }: { q: number }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((_, d) => { if (ref.current) ref.current.rotation.y += d * 0.35; });
  return (
    <Float speed={1.6} rotationIntensity={0.25} floatIntensity={0.6}>
      <mesh ref={ref} position={[0, 0.55, 0]}>
        <icosahedronGeometry args={[1.05, 0]} />
        <Glass q={q} color="#DDE3FF" attenuation="#818CF8" bg="#4F46E5" thickness={0.7} resolution={256} samples={3} />
      </mesh>
      <mesh position={[0, 0.55, 0]}><octahedronGeometry args={[0.32]} /><meshStandardMaterial color="#22D3EE" emissive="#22D3EE" emissiveIntensity={1.6} /></mesh>
    </Float>
  );
}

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
  return <group ref={group} position={position} scale={0.34} rotation={[0, -0.6, 0]}><primitive object={scene} /></group>;
}

function Particle({ to, color }: { to: THREE.Vector3; color: string }) {
  const ref = useRef<THREE.Mesh>(null);
  const t = useRef(Math.random());
  useFrame((_, d) => { t.current = (t.current + d * 0.4) % 1; ref.current?.position.set(to.x * t.current, to.y * t.current + 0.55 * (1 - t.current), to.z * t.current); });
  return <mesh ref={ref}><sphereGeometry args={[0.06, 12, 12]} /><meshBasicMaterial color={color} /></mesh>;
}

/** Distinct geometric identity per agent type (research / trading / data / API execution / verification). */
function Identity({ category }: { category?: string }) {
  const c = (category ?? "").toLowerCase();
  if (/research|analy/.test(c)) return <icosahedronGeometry args={[0.34, 0]} />;
  if (/trad|financ|market/.test(c)) return <torusKnotGeometry args={[0.2, 0.07, 64, 12]} />;
  if (/data/.test(c)) return <boxGeometry args={[0.46, 0.46, 0.46]} />;
  if (/api|exec|compute/.test(c)) return <coneGeometry args={[0.3, 0.55, 6]} />;
  if (/verif|audit/.test(c)) return <dodecahedronGeometry args={[0.32, 0]} />;
  return <sphereGeometry args={[0.3, 32, 32]} />;
}

function AgentNode({ node, pos, onSelect, q }: { node: NetNode; pos: THREE.Vector3; onSelect: (id: string) => void; q: number }) {
  const [hover, setHover] = useState(false);
  const color = node.disputed ? "#EF4444" : COLOR[node.status] ?? "#64748B";
  const line = useMemo(() => new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.55, 0), pos]), [pos]);
  return (
    <group>
      <line><primitive object={line} attach="geometry" /><lineBasicMaterial color={node.active ? "#67E8F9" : "#475569"} transparent opacity={node.active ? 0.95 : 0.5} /></line>
      {node.active && <><Particle to={pos} color="#67E8F9" /><Particle to={pos} color="#C4B5FD" /></>}
      <Float speed={2} floatIntensity={0.4}>
        <mesh position={pos} scale={hover ? 1.3 : 1} onPointerOver={() => setHover(true)} onPointerOut={() => setHover(false)} onClick={() => onSelect(node.id)}>
          <Identity category={node.category} />
          <Glass q={q} color={color} attenuation={color} bg="#312E81" thickness={0.4} resolution={128} samples={2} />
        </mesh>
      </Float>
      {hover && (
        <Html position={pos.clone().add(new THREE.Vector3(0, 0.7, 0))} center distanceFactor={9}>
          <div className="glass glass-strong whitespace-nowrap rounded-xl px-3 py-2 text-xs"><b className="font-semibold">{node.name}</b><br /><span className="font-mono text-muted">{node.status}{node.active ? " / streaming" : ""}</span></div>
        </Html>
      )}
    </group>
  );
}

export default function NetworkScene({ nodes, onSelect, reducedMotion, showRobot = true, onGiveUp }: { nodes: NetNode[]; onSelect: (id: string) => void; reducedMotion: boolean; showRobot?: boolean; onGiveUp?: () => void }) {
  const [q, setQ] = useState(2);
  const positions = useMemo(() => nodes.map((_, i) => {
    const a = (i / Math.max(nodes.length, 1)) * Math.PI * 2 + 0.4;
    const r = 2.5 + (i % 3) * 0.35;
    return new THREE.Vector3(Math.cos(a) * r, 0.2 + Math.sin(i * 1.7) * 0.9, Math.sin(a) * r * 0.75);
  }), [nodes]);
  return (
    <Canvas camera={{ position: [0, 1.9, 8.4], fov: 42 }} dpr={[1, q >= 2 ? 1.25 : 1]} gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}>
      <PerformanceMonitor ms={250} iterations={6} onDecline={() => setQ((v) => { if (v <= 1) onGiveUp?.(); return Math.max(0, v - 1); })} />
      <ambientLight intensity={0.35} />
      <pointLight position={[4, 5, 4]} intensity={60} color="#67E8F9" />
      <pointLight position={[-5, 2, -3]} intensity={50} color="#A78BFA" />
      <Suspense fallback={null}>
        <Environment files="/textures/studio.hdr" environmentIntensity={1.5} />
        <Crystal q={q} />
        <Podium />
        {showRobot && <Robot position={[1.45, -0.85, 1.6]} />}
        {nodes.map((n, i) => <AgentNode key={n.id} node={n} pos={positions[i]} onSelect={onSelect} q={q} />)}
        {q >= 2 && <ContactShadows position={[0, -1.2, 0]} opacity={0.5} scale={9} blur={2.6} far={3} color="#1E1B4B" />}
      </Suspense>
      <OrbitControls enablePan={false} enableZoom={false} minPolarAngle={Math.PI / 3} maxPolarAngle={Math.PI / 2.1} autoRotate={!reducedMotion} autoRotateSpeed={0.5} />
    </Canvas>
  );
}

useGLTF.preload("/models/robot.glb");
