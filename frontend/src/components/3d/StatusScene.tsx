"use client";
import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Float, MeshTransmissionMaterial, PerformanceMonitor } from "@react-three/drei";
import { Suspense, useMemo, useRef } from "react";
import * as THREE from "three";

export type Tone = "neutral" | "pending" | "good" | "bad" | "info" | "special";
const TONE: Record<Tone, string> = { neutral: "#94A3B8", pending: "#F59E0B", good: "#10B981", bad: "#EF4444", info: "#22D3EE", special: "#8B5CF6" };

/** Escrow vault: glass cube holding the protected asset. `open` = release authorized/completed, `locked` = funds held. */
function Vault({ tone, locked, held }: { tone: Tone; locked: boolean; held: boolean }) {
  const door = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const color = TONE[tone];
  useFrame((_, d) => {
    if (door.current) door.current.rotation.y = THREE.MathUtils.lerp(door.current.rotation.y, locked ? 0 : -1.3, Math.min(1, d * 3));
    if (ring.current) ring.current.rotation.z += d * (locked ? 0.2 : 1.2);
  });
  return (
    <Float speed={1.4} floatIntensity={0.35} rotationIntensity={0.12}>
      <group rotation={[0.25, -0.5, 0]}>
        <mesh>
          <boxGeometry args={[1.7, 1.7, 1.7]} />
          <MeshTransmissionMaterial samples={3} resolution={256} thickness={0.5} roughness={0.08} chromaticAberration={0.15} color="#DDE3FF" attenuationColor={color} attenuationDistance={1.4} background={new THREE.Color("#312E81")} />
        </mesh>
        {held && <mesh><octahedronGeometry args={[0.38]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.4} /></mesh>}
        <mesh ref={ring} position={[0, 0, 0.88]}><torusGeometry args={[0.38, 0.045, 12, 48]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.9} /></mesh>
        <group ref={door} position={[-0.85, 0, 0.88]}>
          <mesh position={[0.85, 0, 0]}><boxGeometry args={[1.7, 1.7, 0.06]} /><meshStandardMaterial color="#0B1230" metalness={0.8} roughness={0.35} transparent opacity={0.55} /></mesh>
        </group>
      </group>
    </Float>
  );
}

function shieldShape() {
  const s = new THREE.Shape();
  s.moveTo(0, 1.15); s.bezierCurveTo(0.35, 0.95, 0.75, 0.9, 0.95, 0.85); s.lineTo(0.95, 0.1);
  s.bezierCurveTo(0.95, -0.55, 0.5, -1.0, 0, -1.25); s.bezierCurveTo(-0.5, -1.0, -0.95, -0.55, -0.95, 0.1);
  s.lineTo(-0.95, 0.85); s.bezierCurveTo(-0.75, 0.9, -0.35, 0.95, 0, 1.15);
  return s;
}

/** Verification shield. Visual state mirrors the backend result only; it never implies verification on its own. */
function Shield({ tone, kind }: { tone: Tone; kind: "pending" | "verified" | "rejected" | "other" }) {
  const geo = useMemo(() => new THREE.ExtrudeGeometry(shieldShape(), { depth: 0.28, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 4, curveSegments: 24 }), []);
  const spinner = useRef<THREE.Mesh>(null);
  const color = TONE[tone];
  useFrame((_, d) => { if (spinner.current) spinner.current.rotation.z -= d * (kind === "pending" ? 2.2 : 0); });
  return (
    <Float speed={1.5} floatIntensity={0.4} rotationIntensity={0.15}>
      <group rotation={[0, -0.35, 0]}>
        <mesh geometry={geo} position={[0, 0, -0.14]}>
          <MeshTransmissionMaterial samples={3} resolution={256} thickness={0.5} roughness={0.1} chromaticAberration={0.15} color="#DDE3FF" attenuationColor={color} attenuationDistance={1.1} background={new THREE.Color("#312E81")} />
        </mesh>
        {kind === "pending" && <mesh ref={spinner} position={[0, 0, 0.3]}><torusGeometry args={[0.38, 0.05, 12, 48, Math.PI * 1.5]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.1} /></mesh>}
        {kind === "verified" && (
          <group position={[0, 0, 0.3]}>
            <mesh position={[-0.2, -0.08, 0]} rotation={[0, 0, -0.78]}><boxGeometry args={[0.2, 0.07, 0.07]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.2} /></mesh>
            <mesh position={[0.14, 0.08, 0]} rotation={[0, 0, 0.78]}><boxGeometry args={[0.55, 0.07, 0.07]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.2} /></mesh>
          </group>
        )}
        {kind === "rejected" && (
          <group position={[0, 0, 0.3]}>
            <mesh rotation={[0, 0, 0.78]}><boxGeometry args={[0.65, 0.08, 0.07]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.2} /></mesh>
            <mesh rotation={[0, 0, -0.78]}><boxGeometry args={[0.65, 0.08, 0.07]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.2} /></mesh>
          </group>
        )}
        {kind === "other" && <mesh position={[0, 0, 0.3]}><octahedronGeometry args={[0.22]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={1} /></mesh>}
      </group>
    </Float>
  );
}

export default function StatusScene(p: { onGiveUp?: () => void; variant: "vault" | "shield"; tone: Tone; locked?: boolean; held?: boolean; kind?: "pending" | "verified" | "rejected" | "other" }) {
  return (
    <Canvas camera={{ position: [0, 0.2, 4.6], fov: 40 }} dpr={[1, 1.5]} gl={{ alpha: true, antialias: true }}>
      <PerformanceMonitor ms={250} iterations={6} onDecline={() => p.onGiveUp?.()} />
      <ambientLight intensity={0.4} /><pointLight position={[3, 3, 4]} intensity={40} color="#67E8F9" /><pointLight position={[-4, -1, 2]} intensity={30} color="#A78BFA" />
      <Suspense fallback={null}>
        <Environment files="/textures/studio.hdr" environmentIntensity={1.2} />
        {p.variant === "vault" ? <Vault tone={p.tone} locked={!!p.locked} held={!!p.held} /> : <Shield tone={p.tone} kind={p.kind ?? "other"} />}
      </Suspense>
    </Canvas>
  );
}
