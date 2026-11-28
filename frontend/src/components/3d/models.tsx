"use client";
/**
 * Procedural 3D models. Every model is built to look like the thing its label says it is:
 *   BlockchainCore  - a hexagonal core wrapped by a ring of linked blocks (the chain escrow settles on)
 *   AgentModel      - one recognisable object per agent category (see AGENT_KINDS)
 *   VaultModel      - an escrow vault: framed body, round door, spoked wheel, sliding bolts, the deposit inside
 *   ShieldModel     - a verification shield carrying the backend result (check / cross / spinner / dash)
 * No downloaded meshes: geometry is generated at runtime, so there is nothing extra to ship or license.
 */
import { useFrame } from "@react-three/fiber";
import { MeshTransmissionMaterial } from "@react-three/drei";
import { useMemo, useRef } from "react";
import * as THREE from "three";

/* ------------------------------------------------------------------ materials */

/** quality 2 = real glass transmission (one extra render pass); 1 = cheap physical material. */
export function Glass({ q, color, attenuation, bg, thickness = 0.5, resolution = 256, samples = 3 }: { q: number; color: string; attenuation: string; bg: string; thickness?: number; resolution?: number; samples?: number }) {
  if (q >= 2) return <MeshTransmissionMaterial samples={samples} resolution={resolution} thickness={thickness} chromaticAberration={0.2} roughness={0.06} color={color} attenuationColor={attenuation} attenuationDistance={1.2} background={new THREE.Color(bg)} />;
  return <meshPhysicalMaterial color={attenuation} roughness={0.12} metalness={0.1} clearcoat={1} transparent opacity={0.78} emissive={attenuation} emissiveIntensity={0.25} />;
}
const Metal = ({ color = "#1B2350", rough = 0.32 }: { color?: string; rough?: number }) => <meshStandardMaterial color={color} metalness={0.88} roughness={rough} envMapIntensity={1.1} />;
const Glow = ({ color, intensity = 1.3 }: { color: string; intensity?: number }) => <meshStandardMaterial color={color} emissive={color} emissiveIntensity={intensity} toneMapped={false} />;
const Tint = ({ color, glow = 0.35 }: { color: string; glow?: number }) => <meshPhysicalMaterial color={color} roughness={0.18} metalness={0.25} clearcoat={1} clearcoatRoughness={0.15} emissive={color} emissiveIntensity={glow} />;

/* ------------------------------------------------------------------ blockchain core */

const CHAIN_BLOCKS = 8;

/** Central "blockchain core": a glass hexagonal core holding the settled value, wrapped by a ring of linked blocks.
 *  The brightest block is the newest one; the ring turns against the core so the chain reads as moving forward. */
export function BlockchainCore({ q, animate = true }: { q: number; animate?: boolean }) {
  const core = useRef<THREE.Group>(null);
  const chain = useRef<THREE.Group>(null);
  const hex = useMemo(() => new THREE.CylinderGeometry(0.72, 0.72, 0.9, 6), []);
  const hexEdges = useMemo(() => new THREE.EdgesGeometry(hex), [hex]);
  const block = useMemo(() => new THREE.BoxGeometry(0.24, 0.24, 0.24), []);
  const blockEdges = useMemo(() => new THREE.EdgesGeometry(block), [block]);
  useFrame((_, d) => {
    if (!animate) return;
    if (core.current) core.current.rotation.y += d * 0.3;
    if (chain.current) chain.current.rotation.z -= d * 0.22;
  });
  return (
    <group>
      <group ref={core}>
        <mesh geometry={hex}><Glass q={q} color="#DDE3FF" attenuation="#818CF8" bg="#4F46E5" thickness={0.7} /></mesh>
        <lineSegments geometry={hexEdges}><lineBasicMaterial color="#A5F3FC" transparent opacity={0.9} /></lineSegments>
        <mesh><octahedronGeometry args={[0.3]} /><Glow color="#22D3EE" intensity={1.7} /></mesh>
        {[0.53, -0.53].map((y) => <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.58, 0.022, 8, 6]} /><Glow color="#A78BFA" intensity={1} /></mesh>)}
      </group>
      <group rotation={[Math.PI / 2 - 0.42, 0, 0.2]}>
        <group ref={chain}>
          <mesh><torusGeometry args={[1.28, 0.02, 8, 96]} /><Glow color="#67E8F9" intensity={0.9} /></mesh>
          {Array.from({ length: CHAIN_BLOCKS }).map((_, i) => {
            const a = (i / CHAIN_BLOCKS) * Math.PI * 2;
            const newest = i === 0;
            return (
              <group key={i} position={[Math.cos(a) * 1.28, Math.sin(a) * 1.28, 0]} rotation={[0.5, 0.4, a]}>
                <mesh geometry={block}>{newest ? <Glow color="#22D3EE" intensity={1.1} /> : <Tint color="#4F46E5" glow={0.45} />}</mesh>
                <lineSegments geometry={blockEdges}><lineBasicMaterial color={newest ? "#ECFEFF" : "#A5B4FC"} /></lineSegments>
              </group>
            );
          })}
        </group>
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ agent identities */

export { AGENT_KINDS, agentKind, type AgentKind } from "./kinds";
import type { AgentKind } from "./kinds";

function Magnifier({ color }: { color: string }) {
  return (
    <group rotation={[0, 0, 0.7]} position={[0.06, 0.08, 0]}>
      <mesh><torusGeometry args={[0.23, 0.05, 14, 44]} /><Tint color={color} /></mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.2, 0.2, 0.03, 36]} /><meshPhysicalMaterial color="#A5F3FC" transparent opacity={0.38} roughness={0.04} clearcoat={1} emissive="#22D3EE" emissiveIntensity={0.35} /></mesh>
      <mesh position={[0, -0.42, 0]}><cylinderGeometry args={[0.045, 0.06, 0.34, 14]} /><Metal color="#334155" /></mesh>
    </group>
  );
}
function Candles({ color }: { color: string }) {
  const bars: [number, number, number, string][] = [[-0.22, -0.05, 0.22, "#34D399"], [0, 0.06, 0.36, "#F87171"], [0.22, 0.14, 0.26, "#34D399"]];
  return (
    <group>
      {bars.map(([x, y, h, c]) => (
        <group key={x} position={[x, y, 0]}>
          <mesh><boxGeometry args={[0.13, h, 0.13]} /><Glow color={c} intensity={0.8} /></mesh>
          <mesh><cylinderGeometry args={[0.012, 0.012, h + 0.2, 8]} /><Glow color={c} intensity={0.8} /></mesh>
        </group>
      ))}
      <mesh position={[0, -0.34, 0]}><boxGeometry args={[0.7, 0.04, 0.2]} /><Tint color={color} /></mesh>
    </group>
  );
}
function Database({ color }: { color: string }) {
  return (
    <group>
      {[-0.18, 0, 0.18].map((y) => (
        <group key={y} position={[0, y, 0]}>
          <mesh><cylinderGeometry args={[0.27, 0.27, 0.14, 36]} /><Tint color={color} /></mesh>
          <mesh position={[0, 0.07, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.27, 0.012, 8, 36]} /><Glow color="#ECFEFF" intensity={0.9} /></mesh>
        </group>
      ))}
    </group>
  );
}
function Chip({ color }: { color: string }) {
  const pins = [-0.15, 0, 0.15];
  return (
    <group rotation={[1.05, 0, 0]}>
      <mesh><boxGeometry args={[0.5, 0.1, 0.5]} /><Metal color="#111936" /></mesh>
      <mesh position={[0, 0.06, 0]}><boxGeometry args={[0.24, 0.05, 0.24]} /><Glow color={color} intensity={1.1} /></mesh>
      {pins.flatMap((p) => [[p, 0.3, false], [p, -0.3, false], [0.3, p, true], [-0.3, p, true]] as [number, number, boolean][]).map(([x, z, side], i) => (
        <mesh key={i} position={[x, -0.02, z]}><boxGeometry args={side ? [0.1, 0.03, 0.05] : [0.05, 0.03, 0.1]} /><Metal color="#CBD5E1" rough={0.2} /></mesh>
      ))}
    </group>
  );
}
function Coins({ color }: { color: string }) {
  return (
    <group rotation={[0.25, 0, 0]}>
      {[[-0.12, -0.16, 0], [0.14, -0.02, -0.05], [-0.02, 0.14, 0.03]].map(([x, y, z], i) => (
        <group key={i} position={[x, y, z]} rotation={[Math.PI / 2 - 0.5, 0, 0.2 * i]}>
          <mesh><cylinderGeometry args={[0.2, 0.2, 0.05, 36]} /><meshStandardMaterial color="#FBBF24" metalness={0.9} roughness={0.25} emissive="#B45309" emissiveIntensity={0.35} /></mesh>
          <mesh position={[0, 0.028, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.13, 0.012, 8, 28]} /><Glow color={color} intensity={0.9} /></mesh>
        </group>
      ))}
    </group>
  );
}
function BotHead({ color }: { color: string }) {
  return (
    <group>
      <mesh><boxGeometry args={[0.5, 0.4, 0.36]} /><Tint color={color} /></mesh>
      {[-0.12, 0.12].map((x) => <mesh key={x} position={[x, 0.03, 0.19]}><sphereGeometry args={[0.055, 16, 16]} /><Glow color="#ECFEFF" intensity={1.6} /></mesh>)}
      <mesh position={[0, -0.1, 0.185]}><boxGeometry args={[0.2, 0.025, 0.02]} /><Glow color="#ECFEFF" intensity={1} /></mesh>
      <mesh position={[0, 0.28, 0]}><cylinderGeometry args={[0.014, 0.014, 0.16, 8]} /><Metal color="#CBD5E1" /></mesh>
      <mesh position={[0, 0.38, 0]}><sphereGeometry args={[0.045, 14, 14]} /><Glow color="#22D3EE" intensity={1.6} /></mesh>
      {[-0.28, 0.28].map((x) => <mesh key={x} position={[x, 0, 0]}><boxGeometry args={[0.06, 0.16, 0.16]} /><Metal color="#334155" /></mesh>)}
    </group>
  );
}

/** One recognisable object per agent category. `color` carries the agent's status (active / pending / suspended / disputed). */
export function AgentModel({ kind, color }: { kind: AgentKind; color: string }) {
  switch (kind) {
    case "research": return <Magnifier color={color} />;
    case "trading": return <Candles color={color} />;
    case "data": return <Database color={color} />;
    case "compute": return <Chip color={color} />;
    case "verification": return <group scale={0.33}><ShieldModel color={color} kind="verified" emblem="#ECFEFF" simple /></group>;
    case "buyer": return <Coins color={color} />;
    default: return <BotHead color={color} />;
  }
}

/* ------------------------------------------------------------------ escrow vault */

function roundedSquare(w: number, r: number) {
  const s = new THREE.Shape();
  s.moveTo(-w + r, -w); s.lineTo(w - r, -w); s.quadraticCurveTo(w, -w, w, -w + r); s.lineTo(w, w - r); s.quadraticCurveTo(w, w, w - r, w);
  s.lineTo(-w + r, w); s.quadraticCurveTo(-w, w, -w, w - r); s.lineTo(-w, -w + r); s.quadraticCurveTo(-w, -w, -w + r, -w);
  return s;
}
const DOOR_R = 0.62;
const HALF = 0.95;   // half width of the vault front
const DEPTH = 1.25;  // body depth behind the front frame

/** Escrow vault. `locked` = bolts thrown and door shut (funds held by the contract); unlocked = wheel spins, bolts retract, door swings open.
 *  `held` = the deposit is inside (visible through the glass side panels and the open door); not held = the vault is empty. */
export function VaultModel({ color, locked, held, animate = true }: { color: string; locked: boolean; held: boolean; animate?: boolean }) {
  const door = useRef<THREE.Group>(null);
  const wheel = useRef<THREE.Group>(null);
  const bolts = useRef<THREE.Group>(null);
  const frame = useMemo(() => {
    const s = roundedSquare(HALF, 0.16);
    const hole = new THREE.Path(); hole.absarc(0, 0, DOOR_R + 0.03, 0, Math.PI * 2, true); s.holes.push(hole);
    return new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 3, curveSegments: 40 });
  }, []);
  useFrame((_, d) => {
    const k = animate ? Math.min(1, d * 3) : 1;
    // order matters for the story: bolts retract and the wheel turns first, the door follows
    if (bolts.current) bolts.current.position.x = THREE.MathUtils.lerp(bolts.current.position.x, locked ? 0 : -0.2, Math.min(1, k * 1.8));
    if (wheel.current) wheel.current.rotation.z = THREE.MathUtils.lerp(wheel.current.rotation.z, locked ? 0 : -Math.PI * 1.5, k);
    if (door.current) door.current.rotation.y = THREE.MathUtils.lerp(door.current.rotation.y, locked ? 0 : -1.45, k * 0.7);
  });
  const stacks: [number, number, number][] = [[-0.3, -0.25, 5], [0.12, -0.5, 7], [0.4, -0.15, 4]];
  return (
    <group>
      {/* body: metal back, top, bottom and corner posts; tinted glass sides so the deposit stays visible while locked */}
      <mesh position={[0, 0, -DEPTH]}><boxGeometry args={[HALF * 2, HALF * 2, 0.08]} /><Metal /></mesh>
      {[HALF - 0.04, -HALF + 0.04].map((y) => <mesh key={y} position={[0, y, -DEPTH / 2]}><boxGeometry args={[HALF * 2, 0.08, DEPTH]} /><Metal /></mesh>)}
      {[-1, 1].flatMap((x) => [-1, 1].map((y) => <mesh key={`${x}${y}`} position={[x * (HALF - 0.05), y * (HALF - 0.05), -DEPTH / 2]}><boxGeometry args={[0.1, 0.1, DEPTH]} /><Metal color="#2A3470" /></mesh>))}
      {[-1, 1].map((x) => <mesh key={x} position={[x * (HALF - 0.03), 0, -DEPTH / 2]}><boxGeometry args={[0.03, HALF * 2 - 0.2, DEPTH - 0.1]} /><meshPhysicalMaterial color="#C7D2FE" transparent opacity={0.13} roughness={0.05} clearcoat={1} depthWrite={false} emissive={color} emissiveIntensity={0.1} /></mesh>)}
      {[[-0.7, -0.7], [0.7, -0.7], [-0.7, -DEPTH + 0.15], [0.7, -DEPTH + 0.15]].map(([x, z], i) => <mesh key={i} position={[x, -HALF - 0.07, z + 0.55]}><cylinderGeometry args={[0.09, 0.11, 0.14, 16]} /><Metal color="#0B1026" /></mesh>)}
      {/* front frame with the round door opening */}
      <mesh geometry={frame}><Metal color="#232C63" /></mesh>
      <mesh position={[0, 0, 0.15]}><torusGeometry args={[DOOR_R + 0.06, 0.03, 12, 64]} /><Metal color="#94A3B8" rough={0.2} /></mesh>
      <mesh position={[0, HALF - 0.14, 0.18]}><sphereGeometry args={[0.055, 16, 16]} /><Glow color={color} intensity={1.8} /></mesh>
      {/* inside: the deposit, lit in the status colour */}
      <pointLight position={[0, 0.2, -0.6]} intensity={held ? 3.5 : 1} color={color} distance={3} />
      {held && stacks.map(([x, z, n]) => Array.from({ length: n }).map((_, i) => (
        <mesh key={`${x}${i}`} position={[x, -HALF + 0.11 + i * 0.065, z - 0.35]}><cylinderGeometry args={[0.17, 0.17, 0.055, 28]} /><meshStandardMaterial color="#FBBF24" metalness={0.9} roughness={0.25} emissive="#F59E0B" emissiveIntensity={0.9} /></mesh>
      )))}
      {/* door: hinged on the left */}
      {[0.38, -0.38].map((y) => <mesh key={y} position={[-DOOR_R - 0.06, y, 0.2]}><cylinderGeometry args={[0.05, 0.05, 0.2, 14]} /><Metal color="#94A3B8" rough={0.2} /></mesh>)}
      <group ref={door} position={[-DOOR_R - 0.04, 0, 0.2]}>
        <group position={[DOOR_R + 0.04, 0, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[DOOR_R, DOOR_R, 0.15, 56]} /><Metal color="#141C45" /></mesh>
          <mesh position={[0, 0, 0.076]}><torusGeometry args={[DOOR_R - 0.04, 0.03, 12, 64]} /><Metal color="#94A3B8" rough={0.2} /></mesh>
          {Array.from({ length: 10 }).map((_, i) => { const a = (i / 10) * Math.PI * 2; return <mesh key={i} position={[Math.cos(a) * 0.47, Math.sin(a) * 0.47, 0.08]}><sphereGeometry args={[0.028, 10, 10]} /><Metal color="#CBD5E1" rough={0.2} /></mesh>; })}
          <group ref={wheel} position={[0, 0, 0.13]}>
            <mesh><torusGeometry args={[0.27, 0.032, 12, 48]} /><Metal color="#CBD5E1" rough={0.18} /></mesh>
            {[0, Math.PI / 3, (2 * Math.PI) / 3].map((a) => <mesh key={a} rotation={[0, 0, a]}><boxGeometry args={[0.54, 0.04, 0.04]} /><Metal color="#CBD5E1" rough={0.18} /></mesh>)}
            <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.075, 0.075, 0.09, 20]} /><Glow color={color} intensity={1.5} /></mesh>
          </group>
          <group ref={bolts}>
            {[0.26, 0, -0.26].map((y) => <mesh key={y} position={[DOOR_R + 0.02, y, 0.02]}><boxGeometry args={[0.2, 0.075, 0.075]} /><Metal color="#CBD5E1" rough={0.2} /></mesh>)}
          </group>
        </group>
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ verification shield */

function shieldShape(k = 1) {
  const s = new THREE.Shape();
  s.moveTo(0, 1.15 * k); s.bezierCurveTo(0.35 * k, 0.95 * k, 0.75 * k, 0.9 * k, 0.95 * k, 0.85 * k); s.lineTo(0.95 * k, 0.1 * k);
  s.bezierCurveTo(0.95 * k, -0.55 * k, 0.5 * k, -1.0 * k, 0, -1.25 * k); s.bezierCurveTo(-0.5 * k, -1.0 * k, -0.95 * k, -0.55 * k, -0.95 * k, 0.1 * k);
  s.lineTo(-0.95 * k, 0.85 * k); s.bezierCurveTo(-0.75 * k, 0.9 * k, -0.35 * k, 0.95 * k, 0, 1.15 * k);
  return s;
}
export type ShieldKind = "pending" | "verified" | "rejected" | "other";

/** Verification shield: metal rim, glass face, and an emblem that mirrors the backend result only
 *  (check = verified, cross = rejected, turning arc = pending, dash = anything else). It never implies verification on its own. */
export function ShieldModel({ color, kind, emblem, simple = false, animate = true }: { color: string; kind: ShieldKind; emblem?: string; simple?: boolean; animate?: boolean }) {
  const rim = useMemo(() => new THREE.ExtrudeGeometry(shieldShape(1.09), { depth: 0.2, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 3, curveSegments: 24 }), []);
  const face = useMemo(() => new THREE.ExtrudeGeometry(shieldShape(0.95), { depth: 0.16, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 4, curveSegments: 24 }), []);
  const spinner = useRef<THREE.Group>(null);
  useFrame((_, d) => { if (animate && spinner.current && kind === "pending") spinner.current.rotation.z -= d * 2.2; });
  const e = emblem ?? color;
  const bar = (len: number, pos: [number, number, number], rot: number) => (
    <mesh position={pos} rotation={[0, 0, rot]}><capsuleGeometry args={[0.065, len, 6, 14]} /><Glow color={e} intensity={1.4} /></mesh>
  );
  return (
    <group>
      <mesh geometry={rim} position={[0, 0, -0.2]}><Metal color={simple ? "#334155" : "#2A3470"} rough={0.25} /></mesh>
      <mesh geometry={face} position={[0, 0, -0.02]}>
        {simple ? <Tint color={color} /> : <MeshTransmissionMaterial samples={3} resolution={256} thickness={0.5} roughness={0.1} chromaticAberration={0.15} color="#DDE3FF" attenuationColor={color} attenuationDistance={1.1} background={new THREE.Color("#312E81")} />}
      </mesh>
      <group position={[0, -0.02, 0.26]}>
        {kind === "verified" && <>{bar(0.3, [-0.24, -0.14, 0], 0.78)}{bar(0.68, [0.14, 0.04, 0], -0.72)}</>}
        {kind === "rejected" && <>{bar(0.72, [0, 0, 0], 0.78)}{bar(0.72, [0, 0, 0], -0.78)}</>}
        {kind === "other" && bar(0.5, [0, 0, 0], Math.PI / 2)}
        {kind === "pending" && (
          <group ref={spinner}>
            <mesh><torusGeometry args={[0.4, 0.055, 12, 48, Math.PI * 1.5]} /><Glow color={e} intensity={1.3} /></mesh>
            <mesh position={[0.4, 0, 0]}><sphereGeometry args={[0.085, 14, 14]} /><Glow color="#ECFEFF" intensity={1.6} /></mesh>
          </group>
        )}
      </group>
    </group>
  );
}
