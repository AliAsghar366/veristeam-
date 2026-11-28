"use client";
/**
 * The settlement core: the one hero object of the product, built like a piece of machined equipment.
 *
 *   base        a turntable plinth with a bolt circle, index ticks and a single accent groove
 *   canister    a sealed glass tube between two anodized collars, caged by four guide rods
 *   block stack inside the glass: the chain, as a column of hexagonal machined blocks; the top (newest) block is lit
 *   gimbal      two flat steel rings turning slowly on different axes; the inner one carries three carriages
 *
 * Deliberately restrained: brushed steel, graphite and glass, one accent colour, no mascot, nothing bobbing.
 * The glass is a plain clear material rather than a transmission pass: sharper, and cheaper to draw.
 * Surfaces use CC0 brushed-steel maps (ambientCG Metal009) and are lit by a CC0 warehouse HDRI (Poly Haven); see
 * public/ATTRIBUTION.md. Geometry is generated here, so the only downloads are those two small texture maps and the HDRI.
 */
import { useFrame } from "@react-three/fiber";
import { useTexture } from "@react-three/drei";
import { createContext, useContext, useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";

export const ACCENT = "#22D3EE";
const STEEL = "#B9C1CD";
const GRAPHITE = "#1A1E27";

type Mats = { steel: THREE.Material; graphite: THREE.Material; accent: THREE.Material };
const MatCtx = createContext<Mats | null>(null);

/** Loads the brushed-steel maps once and shares three materials with every part below. Must sit inside <Suspense>. */
export function IndustrialMaterials({ children }: { children: ReactNode }) {
  const [normal, rough] = useTexture(["/textures/brushed-steel-normal.jpg", "/textures/brushed-steel-rough.jpg"]);
  const mats = useMemo<Mats>(() => {
    for (const t of [normal, rough]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); t.anisotropy = 4; t.needsUpdate = true; }
    const common = { normalMap: normal, normalScale: new THREE.Vector2(0.25, 0.25), roughnessMap: rough };
    return {
      steel: new THREE.MeshStandardMaterial({ ...common, color: STEEL, metalness: 1, roughness: 0.62, envMapIntensity: 1.15 }),
      graphite: new THREE.MeshStandardMaterial({ ...common, color: GRAPHITE, metalness: 0.92, roughness: 0.78, envMapIntensity: 0.9 }),
      accent: new THREE.MeshStandardMaterial({ color: ACCENT, emissive: ACCENT, emissiveIntensity: 1.6, toneMapped: false }),
    };
  }, [normal, rough]);
  return <MatCtx.Provider value={mats}>{children}</MatCtx.Provider>;
}
export function useMats(): Mats {
  const m = useContext(MatCtx);
  if (!m) throw new Error("industrial parts must be rendered inside <IndustrialMaterials>");
  return m;
}

/** A flat machined ring (rectangular cross-section) lying in the XZ plane. */
function ringGeometry(r: number, width: number, height: number, segments = 128) {
  const a = r - width / 2, b = r + width / 2, h = height / 2;
  return new THREE.LatheGeometry([new THREE.Vector2(a, -h), new THREE.Vector2(b, -h), new THREE.Vector2(b, h), new THREE.Vector2(a, h), new THREE.Vector2(a, -h)], segments);
}
export function MachinedRing({ r, width = 0.07, height = 0.05, material }: { r: number; width?: number; height?: number; material: THREE.Material }) {
  const geo = useMemo(() => ringGeometry(r, width, height), [r, width, height]);
  return <mesh geometry={geo} material={material} />;
}

/** Evenly spaced copies of one small part around a circle (bolts, ticks, rods), drawn as a single instanced mesh. */
function Around({ count, r, y = 0, geometry, material }: { count: number; r: number; y?: number; geometry: THREE.BufferGeometry; material: THREE.Material }) {
  const mesh = useMemo(() => {
    const im = new THREE.InstancedMesh(geometry, material, count);
    const o = new THREE.Object3D();
    for (let i = 0; i < count; i++) { const a = (i / count) * Math.PI * 2; o.position.set(Math.cos(a) * r, y, Math.sin(a) * r); o.rotation.set(0, -a, 0); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }
    im.instanceMatrix.needsUpdate = true;
    return im;
  }, [count, r, y, geometry, material]);
  return <primitive object={mesh} />;
}
const GEO = {
  bolt: new THREE.CylinderGeometry(0.055, 0.055, 0.04, 6),
  smallBolt: new THREE.CylinderGeometry(0.04, 0.04, 0.04, 6),
  tick: new THREE.BoxGeometry(0.06, 0.006, 0.012),
  rod: new THREE.CylinderGeometry(0.026, 0.026, 1.62, 12),
};

function Base() {
  const m = useMats();
  return (
    <group position={[0, -1.05, 0]}>
      <mesh material={m.graphite}><cylinderGeometry args={[1.92, 2.02, 0.16, 96]} /></mesh>
      <mesh material={m.steel} position={[0, 0.105, 0]}><cylinderGeometry args={[1.66, 1.7, 0.05, 96]} /></mesh>
      <mesh material={m.accent} position={[0, 0.082, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[1.79, 0.012, 8, 128]} /></mesh>
      <Around count={12} r={1.5} y={0.145} geometry={GEO.bolt} material={m.graphite} />
      <Around count={72} r={1.865} y={0.083} geometry={GEO.tick} material={m.steel} />
    </group>
  );
}

const BLOCKS = 5;

/** The chain as hardware: hexagonal blocks stacked on a spindle. Alternate blocks counter-rotate; the newest one on top is lit. */
function BlockStack({ animate }: { animate: boolean }) {
  const m = useMats();
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame((_, d) => { if (animate) refs.current.forEach((g, i) => { if (g) g.rotation.y += d * (i % 2 ? -0.25 : 0.25); }); });
  return (
    <group>
      <mesh material={m.steel}><cylinderGeometry args={[0.045, 0.045, 1.5, 16]} /></mesh>
      {Array.from({ length: BLOCKS }).map((_, i) => {
        const newest = i === BLOCKS - 1;
        return (
          <group key={i} position={[0, -0.52 + i * 0.26, 0]} ref={(g) => { refs.current[i] = g; }}>
            <mesh material={newest ? m.steel : m.graphite}><cylinderGeometry args={[0.3, 0.3, 0.15, 6]} /></mesh>
            <mesh material={m.accent} position={[0, 0.082, 0]} scale={newest ? 1 : 0.62}><cylinderGeometry args={[0.2, 0.2, 0.012, 6]} /></mesh>
          </group>
        );
      })}
    </group>
  );
}

function Canister({ q, animate }: { q: number; animate: boolean }) {
  const m = useMats();
  return (
    <group>
      {/* lower flange and collar */}
      <mesh material={m.steel} position={[0, -0.9, 0]}><cylinderGeometry args={[0.8, 0.84, 0.08, 64]} /></mesh>
      <Around count={8} r={0.71} y={-0.85} geometry={GEO.smallBolt} material={m.graphite} />
      <mesh material={m.graphite} position={[0, -0.72, 0]}><cylinderGeometry args={[0.6, 0.66, 0.3, 64]} /></mesh>
      <mesh material={m.accent} position={[0, -0.565, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.56, 0.008, 8, 96]} /></mesh>
      {/* sealed glass tube with the block stack inside */}
      <mesh position={[0, 0.2, 0]}>
        <cylinderGeometry args={[0.5, 0.5, 1.52, 64, 1, true]} />
        {/* clear glass: thin, reflective and see-through, so the stack inside stays sharp (and no extra render pass) */}
        <meshPhysicalMaterial color="#CFE0F5" transparent opacity={q >= 2 ? 0.13 : 0.1} roughness={0.02} metalness={0} clearcoat={1} clearcoatRoughness={0.02} envMapIntensity={q >= 2 ? 2.2 : 1.2} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <group position={[0, 0.2, 0]}><BlockStack animate={animate} /></group>
      <Around count={4} r={0.58} y={0.2} geometry={GEO.rod} material={m.steel} />
      {/* upper collar, cap and status lamp */}
      <mesh material={m.graphite} position={[0, 1.08, 0]}><cylinderGeometry args={[0.66, 0.6, 0.24, 64]} /></mesh>
      <mesh material={m.steel} position={[0, 1.25, 0]}><cylinderGeometry args={[0.4, 0.52, 0.1, 64]} /></mesh>
      <mesh material={m.accent} position={[0, 1.31, 0]}><cylinderGeometry args={[0.09, 0.09, 0.025, 24]} /></mesh>
    </group>
  );
}

function Gimbal({ animate }: { animate: boolean }) {
  const m = useMats();
  const inner = useRef<THREE.Group>(null), outer = useRef<THREE.Group>(null);
  useFrame((_, d) => { if (!animate) return; if (inner.current) inner.current.rotation.y += d * 0.18; if (outer.current) outer.current.rotation.y -= d * 0.1; });
  return (
    <group position={[0, 0.2, 0]}>
      <group rotation={[0.42, 0, 0.16]}>
        <group ref={inner}>
          <MachinedRing r={1.22} width={0.075} height={0.045} material={m.steel} />
          {[0, 1, 2].map((i) => { const a = (i / 3) * Math.PI * 2; return (
            <group key={i} position={[Math.cos(a) * 1.22, 0, Math.sin(a) * 1.22]} rotation={[0, -a, 0]}>
              <mesh material={m.graphite}><boxGeometry args={[0.16, 0.11, 0.24]} /></mesh>
              <mesh material={m.accent} position={[0.083, 0, 0]}><boxGeometry args={[0.006, 0.03, 0.12]} /></mesh>
            </group>
          ); })}
        </group>
      </group>
      <group rotation={[-0.16, 0, -0.2]}>
        <group ref={outer}><MachinedRing r={1.52} width={0.05} height={0.03} material={m.steel} /></group>
      </group>
    </group>
  );
}

/** The complete hero object. Origin is the centre of the base's footprint at canister mid-height (y = 0 is roughly the tube's lower third). */
export function SettlementCore({ q, animate = true }: { q: number; animate?: boolean }) {
  return (
    <group>
      <Base />
      <Canister q={q} animate={animate} />
      <Gimbal animate={animate} />
    </group>
  );
}

/** A docked agent: a hexagonal steel module with a status lamp ring. Used bare on the landing page and as the pad under
 *  a category model on the dashboard. `color` carries status only. */
export function AgentModule({ color, lit = true }: { color: string; lit?: boolean }) {
  const m = useMats();
  return (
    <group>
      <mesh material={m.graphite}><cylinderGeometry args={[0.24, 0.26, 0.1, 6]} /></mesh>
      <mesh material={m.steel} position={[0, 0.058, 0]}><cylinderGeometry args={[0.17, 0.17, 0.02, 6]} /></mesh>
      <mesh position={[0, 0.072, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.105, 0.012, 8, 32]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={lit ? 1.7 : 0.25} toneMapped={false} /></mesh>
    </group>
  );
}
