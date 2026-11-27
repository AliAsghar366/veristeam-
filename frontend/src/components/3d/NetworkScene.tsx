"use client";
import { Canvas, useFrame } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { NetNode } from "./types";

const COLOR: Record<string, string> = { active: "#2563EB", pending: "#F59E0B", suspended: "#EF4444", inactive: "#64748B" };

function Core() {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, d) => { if (ref.current) ref.current.rotation.y += d * 0.5; });
  return (
    <group position={[0, 0.3, 0]}>
      <group ref={ref}>
        <mesh><icosahedronGeometry args={[0.95, 0]} /><meshStandardMaterial color="#312E81" emissive="#6366F1" emissiveIntensity={0.55} transparent opacity={0.55} roughness={0.15} metalness={0.4} /></mesh>
        <mesh><icosahedronGeometry args={[1.0, 0]} /><meshBasicMaterial color="#A5B4FC" wireframe transparent opacity={0.6} /></mesh>
        <mesh><octahedronGeometry args={[0.38]} /><meshStandardMaterial color="#22D3EE" emissive="#22D3EE" emissiveIntensity={1} /></mesh>
      </group>
      {[1.7, 2.2, 2.7].map((r, i) => (
        <mesh key={r} position={[0, -1.25 - i * 0.07, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[r, 0.025, 8, 64]} /><meshBasicMaterial color={i === 1 ? "#8B5CF6" : "#2563EB"} transparent opacity={0.8 - i * 0.2} /></mesh>
      ))}
      <mesh position={[0, -1.4, 0]}><cylinderGeometry args={[1.6, 1.9, 0.2, 48]} /><meshStandardMaterial color="#0B1020" emissive="#2563EB" emissiveIntensity={0.25} /></mesh>
    </group>
  );
}

function Particle({ to, color }: { to: THREE.Vector3; color: string }) {
  const ref = useRef<THREE.Mesh>(null);
  const t = useRef(Math.random());
  useFrame((_, d) => {
    t.current = (t.current + d * 0.45) % 1;
    ref.current?.position.set(to.x * t.current, to.y * t.current, to.z * t.current);
  });
  return <mesh ref={ref}><sphereGeometry args={[0.07, 12, 12]} /><meshBasicMaterial color={color} /></mesh>;
}

function AgentNode({ node, pos, onSelect }: { node: NetNode; pos: THREE.Vector3; onSelect: (id: string) => void }) {
  const [hover, setHover] = useState(false);
  const color = node.disputed ? "#EF4444" : COLOR[node.status] ?? "#64748B";
  const line = useMemo(() => new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), pos]), [pos]);
  return (
    <group>
      <line>
        <primitive object={line} attach="geometry" />
        <lineBasicMaterial color={node.active ? "#22D3EE" : "#263449"} transparent opacity={node.active ? 0.9 : 0.6} />
      </line>
      {node.active && <><Particle to={pos} color="#22D3EE" /><Particle to={pos} color="#8B5CF6" /></>}
      <mesh position={pos} scale={hover ? 1.35 : 1} onPointerOver={() => setHover(true)} onPointerOut={() => setHover(false)} onClick={() => onSelect(node.id)}>
        <sphereGeometry args={[0.28, 24, 24]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={hover || node.active ? 0.9 : 0.3} />
      </mesh>
      {hover && (
        <Html position={pos.clone().add(new THREE.Vector3(0, 0.55, 0))} center distanceFactor={9}>
          <div className="glass whitespace-nowrap rounded-lg px-3 py-2 text-xs"><b>{node.name}</b><br /><span className="font-mono text-muted">{node.status}{node.active ? " · streaming" : ""}</span></div>
        </Html>
      )}
    </group>
  );
}

export default function NetworkScene({ nodes, onSelect, reducedMotion }: { nodes: NetNode[]; onSelect: (id: string) => void; reducedMotion: boolean }) {
  const positions = useMemo(() => nodes.map((_, i) => {
    const a = (i / Math.max(nodes.length, 1)) * Math.PI * 2;
    const r = 3 + (i % 3) * 0.5;
    return new THREE.Vector3(Math.cos(a) * r, Math.sin(i * 1.7) * 1.2, Math.sin(a) * r);
  }), [nodes]);
  return (
    <Canvas camera={{ position: [0, 1.8, 6.2], fov: 50 }} dpr={[1, 1.75]} gl={{ antialias: true, powerPreference: "high-performance" }} aria-label="3D agent network">
      <ambientLight intensity={0.5} /><pointLight position={[5, 6, 5]} intensity={40} color="#22D3EE" />
      <Core />
      {nodes.map((n, i) => <AgentNode key={n.id} node={n} pos={positions[i]} onSelect={onSelect} />)}
      <OrbitControls enablePan={false} enableZoom={false} autoRotate={!reducedMotion} autoRotateSpeed={0.6} />
    </Canvas>
  );
}
