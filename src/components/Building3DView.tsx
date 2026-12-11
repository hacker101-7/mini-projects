'use client';

/**
 * src/components/Building3DView.tsx
 * ----------------------------------------------------------------------------
 * Interactive 3D CAD architectural viewport built with React Three Fiber.
 *
 * Features
 *  - Modular structural frame: concrete foundation pilings, perimeter columns,
 *    floor slabs, central service core, rooftop mechanical penthouse.
 *  - Per-program floor massing: retail colonnade, office mullions, data-center
 *    chillers & server arrays, logistics loading docks & steel trusses.
 *  - CAD toolbar: Solid Massing vs X-Ray Wireframe, camera presets
 *    (Isometric / Front Elevation / Top Site Plan / Free Orbit),
 *    orthographic / perspective toggle.
 *  - Hover & click any floor -> crisp navy/white callout with Floor Plate Area,
 *    Structural Load %, Monthly Revenue, Monthly OpEx, Net Yield.
 *  - Ghost preview of the next floor before CapEx is committed.
 *  - Structural load limit visually enforced (floors 6+ locked until the deep
 *    foundation upgrade widens the core & pilings).
 * ----------------------------------------------------------------------------
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import {
  Edges,
  Grid,
  Html,
  OrbitControls,
  OrthographicCamera,
  PerspectiveCamera,
} from '@react-three/drei';
import type {
  BuildingFloor,
  FloorType,
} from '@/types/finance';
import {
  DEEP_FOUNDATION_CAPEX_USD,
  floorOpEx,
  getFloorSpec,
  maxAllowedFloors,
} from '@/lib/financeEngine';

/* ------------------------------------------------------------------ palette */
const NAVY = '#0A192F';
const NAVY2 = '#0F294A';
const ICE = '#F8FAFC';
const STEEL = '#CBD5E1';
const HIGHLIGHT = '#1B4A7A';

/* --------------------------------------------------------------- dimensions */
const FOOTPRINT_W = 24; // X metres
const FOOTPRINT_D = 16; // Z metres
const GROUND_H = 8; // double-height ground retail
const FLOOR_H = 4; // typical floor-to-floor
const PILE_DEPTH = 3;

function floorBaseY(level: number): number {
  let y = 0;
  for (let i = 1; i < level; i++) y += i === 1 ? GROUND_H : FLOOR_H;
  return y;
}
function floorHeight(level: number): number {
  return level === 1 ? GROUND_H : FLOOR_H;
}

export interface Building3DViewProps {
  floors: BuildingFloor[];
  deepFoundation: boolean;
  selectedLevel: number | null;
  onSelectFloor: (level: number | null) => void;
  /** Type currently being previewed on a "Construct Floor" hover. */
  ghostType: FloorType | null;
  /** Override the ghost preview level (defaults to next available). */
  ghostLevelOverride?: number | null;
}

type CameraPreset = 'iso' | 'front' | 'top' | 'orbit';

/* =========================================================== core geometry */
function Foundation({
  wireframe,
  deep,
}: {
  wireframe: boolean;
  deep: boolean;
}) {
  const pilePositions: [number, number][] = [];
  const cols = deep ? 5 : 4;
  const rows = deep ? 4 : 3;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const x = (i / (cols - 1) - 0.5) * (FOOTPRINT_W - 4);
      const z = (j / (rows - 1) - 0.5) * (FOOTPRINT_D - 4);
      pilePositions.push([x, z]);
    }
  }
  return (
    <group>
      {/* grade slab */}
      <mesh position={[0, -0.4, 0]} receiveShadow>
        <boxGeometry args={[FOOTPRINT_W + 2, 0.8, FOOTPRINT_D + 2]} />
        <meshStandardMaterial
          color={STEEL}
          transparent
          opacity={wireframe ? 0.12 : 0.9}
          metalness={0.1}
          roughness={0.9}
        />
        <Edges color={NAVY} />
      </mesh>
      {pilePositions.map(([x, z], idx) => (
        <mesh key={idx} position={[x, -PILE_DEPTH / 2 - 0.8, z]}>
          <cylinderGeometry args={[deep ? 0.7 : 0.45, deep ? 0.7 : 0.45, PILE_DEPTH, 12]} />
          <meshStandardMaterial
            color={NAVY2}
            transparent
            opacity={wireframe ? 0.12 : 0.95}
          />
          <Edges color={NAVY} />
        </mesh>
      ))}
    </group>
  );
}

function PerimeterColumns({
  wireframe,
  topY,
}: {
  wireframe: boolean;
  topY: number;
}) {
  const positions: [number, number][] = [
    [-FOOTPRINT_W / 2, -FOOTPRINT_D / 2],
    [FOOTPRINT_W / 2, -FOOTPRINT_D / 2],
    [FOOTPRINT_W / 2, FOOTPRINT_D / 2],
    [-FOOTPRINT_W / 2, FOOTPRINT_D / 2],
    [0, -FOOTPRINT_D / 2],
    [0, FOOTPRINT_D / 2],
    [-FOOTPRINT_W / 2, 0],
    [FOOTPRINT_W / 2, 0],
  ];
  return (
    <group>
      {positions.map(([x, z], idx) => (
        <mesh key={idx} position={[x, topY / 2, z]}>
          <boxGeometry args={[0.6, topY, 0.6]} />
          <meshStandardMaterial
            color={ICE}
            transparent
            opacity={wireframe ? 0.1 : 1}
            metalness={0.2}
            roughness={0.6}
          />
          <Edges color={NAVY} />
        </mesh>
      ))}
    </group>
  );
}

function CentralCore({
  wireframe,
  deep,
  topY,
}: {
  wireframe: boolean;
  deep: boolean;
  topY: number;
}) {
  const w = deep ? 9 : 6;
  const d = deep ? 7 : 5;
  return (
    <mesh position={[0, topY / 2 - 0.5, 0]}>
      <boxGeometry args={[w, topY + 1, d]} />
      <meshStandardMaterial
        color={deep ? HIGHLIGHT : NAVY2}
        transparent
        opacity={wireframe ? 0.08 : 0.92}
        metalness={0.3}
        roughness={0.5}
      />
      <Edges color={NAVY} />
    </mesh>
  );
}

function Penthouse({ wireframe, deep, topY }: { wireframe: boolean; deep: boolean; topY: number }) {
  return (
    <mesh position={[deep ? -3 : 0, topY + 1.4, 0]}>
      <boxGeometry args={[deep ? 8 : 6, 2.8, deep ? 6 : 4]} />
      <meshStandardMaterial
        color={STEEL}
        transparent
        opacity={wireframe ? 0.1 : 0.95}
        metalness={0.3}
        roughness={0.5}
      />
      <Edges color={NAVY} />
    </mesh>
  );
}

/* ========================================================= floor massing */
function FloorUnit({
  floor,
  wireframe,
  selected,
  hovered,
  onSelect,
  onHover,
  deep,
}: {
  floor: BuildingFloor;
  wireframe: boolean;
  selected: boolean;
  hovered: boolean;
  onSelect: (level: number) => void;
  onHover: (level: number | null) => void;
  deep: boolean;
}) {
  const baseY = floorBaseY(floor.level);
  const h = floorHeight(floor.level);
  const spec = getFloorSpec(floor.type);
  const active = selected || hovered;

  const fillColor = selected ? HIGHLIGHT : hovered ? '#2C5B86' : ICE;
  const edgeColor = active ? '#FFFFFF' : NAVY;

  const sharedProps = {
    position: [0, baseY + h / 2, 0] as [number, number, number],
    onClick: (e: any) => {
      e.stopPropagation();
      onSelect(floor.level);
    },
    onPointerOver: (e: any) => {
      e.stopPropagation();
      onHover(floor.level);
    },
    onPointerOut: () => onHover(null),
  };

  return (
    <group>
      {/* structural floor slab */}
      <mesh {...sharedProps}>
        <boxGeometry args={[FOOTPRINT_W, h, FOOTPRINT_D]} />
        <meshStandardMaterial
          color={fillColor}
          transparent
          opacity={wireframe ? 0.06 : active ? 0.96 : 0.9}
          metalness={0.15}
          roughness={0.65}
        />
        <Edges color={edgeColor} threshold={15} />
      </mesh>

      {floor.type === 'retail' && <RetailShell baseY={baseY} h={h} wireframe={wireframe} active={active} />}
      {floor.type === 'office' && <OfficeShell baseY={baseY} h={h} wireframe={wireframe} active={active} />}
      {floor.type === 'datacenter' && <DataCenterShell baseY={baseY} h={h} wireframe={wireframe} active={active} />}
      {floor.type === 'logistics' && <LogisticsShell baseY={baseY} h={h} wireframe={wireframe} active={active} />}

      {selected && (
        <Html position={[FOOTPRINT_W / 2 + 1.5, baseY + h / 2, 0]} distanceFactor={28} occlude={false}>
          <FloorCallout floor={floor} deep={deep} />
        </Html>
      )}
    </group>
  );
}

function RetailShell({ baseY, h, wireframe, active }: { baseY: number; h: number; wireframe: boolean; active: boolean }) {
  return (
    <group>
      {/* glass curtain wall */}
      <mesh position={[0, baseY + h / 2, FOOTPRINT_D / 2 + 0.05]}>
        <boxGeometry args={[FOOTPRINT_W - 1, h - 0.5, 0.1]} />
        <meshStandardMaterial
          color={active ? '#BFE3FF' : '#9CC7E8'}
          transparent
          opacity={wireframe ? 0.05 : 0.35}
          metalness={0.4}
          roughness={0.1}
        />
        <Edges color={NAVY} />
      </mesh>
      {/* colonnade */}
      {[-1, -0.33, 0.33, 1].map((t, i) => (
        <mesh key={i} position={[t * (FOOTPRINT_W / 2 - 1), baseY + 1.2, FOOTPRINT_D / 2 + 0.4]}>
          <cylinderGeometry args={[0.35, 0.35, h - 2.4, 10]} />
          <meshStandardMaterial color={ICE} transparent opacity={wireframe ? 0.1 : 1} />
          <Edges color={NAVY} />
        </mesh>
      ))}
    </group>
  );
}

function OfficeShell({ baseY, h, wireframe, active }: { baseY: number; h: number; wireframe: boolean; active: boolean }) {
  const mullions = [-1, -0.6, -0.2, 0.2, 0.6, 1];
  return (
    <group>
      {/* window mullions on the two long faces */}
      {[FOOTPRINT_D / 2, -FOOTPRINT_D / 2].map((z, face) =>
        mullions.map((t, i) => (
          <mesh key={`${face}-${i}`} position={[t * (FOOTPRINT_W / 2 - 0.5), baseY + h / 2, z]}>
            <boxGeometry args={[0.18, h - 0.6, 0.18]} />
            <meshStandardMaterial color={NAVY2} transparent opacity={wireframe ? 0.2 : 1} />
          </mesh>
        ))
      )}
      {/* interior partition grid */}
      {[-0.5, 0, 0.5].map((x, i) => (
        <mesh key={i} position={[x * (FOOTPRINT_W / 2 - 2), baseY + 1.4, 0]}>
          <boxGeometry args={[0.12, h - 2.5, FOOTPRINT_D - 4]} />
          <meshStandardMaterial color={STEEL} transparent opacity={wireframe ? 0.15 : 0.6} />
        </mesh>
      ))}
    </group>
  );
}

function DataCenterShell({ baseY, h, wireframe, active }: { baseY: number; h: number; wireframe: boolean; active: boolean }) {
  return (
    <group>
      {/* cooling chiller units on the slab */}
      {[-1, 0, 1].map((x, i) => (
        <mesh key={`c${i}`} position={[x * 6, baseY + 1.1, -FOOTPRINT_D / 2 + 2]}>
          <boxGeometry args={[3, 2.2, 2.5]} />
          <meshStandardMaterial color={STEEL} transparent opacity={wireframe ? 0.12 : 0.95} />
          <Edges color={NAVY} />
        </mesh>
      ))}
      {/* dark-navy server rack arrays */}
      {[-1, -0.5, 0, 0.5, 1].map((x, i) => (
        <mesh key={`s${i}`} position={[x * 4, baseY + 1.6, FOOTPRINT_D / 2 - 3]}>
          <boxGeometry args={[1.4, 3.2, 4]} />
          <meshStandardMaterial color={NAVY} transparent opacity={wireframe ? 0.1 : 0.96} metalness={0.5} roughness={0.4} />
          <Edges color={ICE} threshold={15} />
        </mesh>
      ))}
    </group>
  );
}

function LogisticsShell({ baseY, h, wireframe, active }: { baseY: number; h: number; wireframe: boolean; active: boolean }) {
  return (
    <group>
      {/* loading dock cutouts (gaps on rear wall) */}
      {[-1, 1].map((x, i) => (
        <mesh key={`d${i}`} position={[x * 7, baseY + 1.5, -FOOTPRINT_D / 2 - 0.1]}>
          <boxGeometry args={[4, 3, 0.2]} />
          <meshStandardMaterial color={NAVY2} transparent opacity={wireframe ? 0.15 : 1} />
          <Edges color={NAVY} />
        </mesh>
      ))}
      {/* structural steel roof trusses */}
      {[-1, -0.5, 0, 0.5, 1].map((x, i) => (
        <mesh key={`t${i}`} position={[x * (FOOTPRINT_W / 2 - 1), baseY + h - 0.2, 0]}>
          <boxGeometry args={[0.3, 0.3, FOOTPRINT_D - 1]} />
          <meshStandardMaterial color={HIGHLIGHT} transparent opacity={wireframe ? 0.2 : 1} metalness={0.4} />
        </mesh>
      ))}
    </group>
  );
}

/* ============================================================== cad callout */
function FloorCallout({ floor, deep }: { floor: BuildingFloor; deep: boolean }) {
  const spec = getFloorSpec(floor.type);
  const opEx = floorOpEx(spec.baseMonthlyOpExUSD, floor.level);
  const revenue = spec.baseMonthlyRevenueUSD;
  const netYield = ((revenue - opEx) / spec.capexUSD) * 12 * 100;
  const perFloorCapacity = deep ? 1.84 : 1.15;
  const loadPct = Math.min(100, (spec.structuralLoadFactor / perFloorCapacity) * 100);

  return (
    <div
      style={{ width: 232 }}
      className="rounded-sm border border-navy bg-ice/95 px-3 py-2 font-mono text-[11px] leading-tight text-navy shadow-blueprint"
    >
      <div className="flex items-center justify-between border-b border-navy pb-1">
        <span className="font-bold uppercase tracking-wide">L{floor.level} · {spec.label}</span>
      </div>
      <Row label="Floor Plate" value={`${spec.plateAreaSqFt.toLocaleString()} ft²`} />
      <Row label="Struct. Load" value={`${loadPct.toFixed(0)}%`} />
      <Row label="Monthly Rev" value={`$${revenue.toLocaleString()}`} />
      <Row label="Monthly OpEx" value={`$${Math.round(opEx).toLocaleString()}`} />
      <Row label="Net Yield" value={`${netYield.toFixed(1)}%`} accent />
    </div>
  );
}

function Row({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="flex items-center justify-between py-[2px]">
      <span className="text-navy/60">{label}</span>
      <span className={accent ? 'font-bold text-navy' : 'font-semibold'}>{value}</span>
    </div>
  );
}

/* ============================================================ ghost preview */
function GhostFloor({
  level,
  type,
  locked,
}: {
  level: number;
  type: FloorType;
  locked: boolean;
}) {
  const baseY = floorBaseY(level);
  const h = floorHeight(level);
  const spec = getFloorSpec(type);
  return (
    <group>
      <mesh position={[0, baseY + h / 2, 0]}>
        <boxGeometry args={[FOOTPRINT_W, h, FOOTPRINT_D]} />
        <meshStandardMaterial
          color={locked ? '#7F1D1D' : '#FFFFFF'}
          transparent
          opacity={0.12}
          depthWrite={false}
        />
        <Edges color={locked ? '#DC2626' : '#FFFFFF'} />
      </mesh>
      <Html position={[0, baseY + h + 0.5, 0]} center distanceFactor={26}>
        <div
          className={`whitespace-nowrap rounded-sm border px-2 py-1 font-mono text-[11px] font-bold ${
            locked
              ? 'border-red-700 bg-red-50 text-red-700'
              : 'border-navy bg-ice text-navy'
          }`}
        >
          {locked
            ? `LOCKED · FUND DEEP FOUNDATION ($${DEEP_FOUNDATION_CAPEX_USD.toLocaleString()})`
            : `GHOST · L${level} ${spec.label}`}
        </div>
      </Html>
    </group>
  );
}

/* ===================================================== dimension annotations */
function DimensionLines({ topY }: { topY: number }) {
  return (
    <group>
      {/* vertical dimension on the left edge */}
      <mesh position={[-FOOTPRINT_W / 2 - 3, topY / 2, 0]}>
        <boxGeometry args={[0.06, topY, 0.06]} />
        <meshBasicMaterial color={ICE} transparent opacity={0.5} />
      </mesh>
      {/* horizontal site dimension */}
      <mesh position={[0, -0.2, FOOTPRINT_D / 2 + 4]}>
        <boxGeometry args={[FOOTPRINT_W, 0.06, 0.06]} />
        <meshBasicMaterial color={ICE} transparent opacity={0.5} />
      </mesh>
      <Html position={[-FOOTPRINT_W / 2 - 4, topY / 2, 0]} center distanceFactor={30}>
        <div className="whitespace-nowrap rounded-sm border border-ice bg-navy/90 px-1.5 py-0.5 font-mono text-[10px] text-ice">
          {topY.toFixed(0)} m
        </div>
      </Html>
    </group>
  );
}

/* ============================================================== camera rig */
function CameraRig({
  preset,
  topY,
  controlsRef,
}: {
  preset: CameraPreset;
  topY: number;
  controlsRef: React.MutableRefObject<any>;
}) {
  const { camera } = useThree();
  useEffect(() => {
    if (preset === 'orbit') return; // let user drive free orbit
    const mid = topY > 0 ? topY / 2 : 4;
    const target: [number, number, number] = [0, mid, 0];
    let pos: [number, number, number];
    if (preset === 'iso') pos = [42, topY + 18, 42];
    else if (preset === 'front') pos = [0, mid, topY + 36];
    else pos = [0.01, topY + 60, 0.01]; // top site plan
    camera.position.set(...pos);
    camera.lookAt(...target);
    if (controlsRef.current) {
      controlsRef.current.target.set(...target);
      controlsRef.current.update();
    }
  }, [preset, topY, camera, controlsRef]);
  return null;
}

/* ==================================================================== scene */
function Scene({
  floors,
  deepFoundation,
  selectedLevel,
  onSelectFloor,
  ghostType,
  ghostLevelOverride,
  wireframe,
  preset,
  ortho,
}: Building3DViewProps & {
  wireframe: boolean;
  preset: CameraPreset;
  ortho: boolean;
}) {
  const controlsRef = useRef<any>(null);
  const [hovered, setHovered] = useState<number | null>(null);

  const topLevel = floors.length > 0 ? Math.max(...floors.map((f) => f.level)) : 0;
  const topY = topLevel > 0 ? floorBaseY(topLevel) + floorHeight(topLevel) : GROUND_H;

  const ghostLevel = ghostLevelOverride ?? topLevel + 1;
  const allowed = maxAllowedFloors({ deepFoundation } as any);
  const ghostLocked = ghostLevel > allowed;

  const camTarget = topY > 0 ? topY / 2 : 4;

  return (
    <>
      <color attach="background" args={[NAVY]} />
      <ambientLight intensity={0.85} />
      <directionalLight position={[30, 50, 20]} intensity={1.1} color={ICE} />
      <directionalLight position={[-30, 20, -20]} intensity={0.4} color={STEEL} />

      <Grid
        args={[400, 400]}
        cellSize={2}
        cellThickness={0.6}
        cellColor={'#7C8BA1'}
        sectionSize={10}
        sectionThickness={1.2}
        sectionColor={ICE}
        fadeDistance={160}
        fadeStrength={1.4}
        infiniteGrid
        position={[0, 0.02, 0]}
      />

      <Foundation wireframe={wireframe} deep={deepFoundation} />
      <PerimeterColumns wireframe={wireframe} topY={topY} />
      <CentralCore wireframe={wireframe} deep={deepFoundation} topY={topY} />
      <Penthouse wireframe={wireframe} deep={deepFoundation} topY={topY} />

      {floors.map((f) => (
        <FloorUnit
          key={f.id}
          floor={f}
          wireframe={wireframe}
          selected={selectedLevel === f.level}
          hovered={hovered === f.level}
          onSelect={onSelectFloor}
          onHover={setHovered}
          deep={deepFoundation}
        />
      ))}

      {ghostType && ghostLevel > 0 && (
        <GhostFloor level={ghostLevel} type={ghostType} locked={ghostLocked} />
      )}

      <DimensionLines topY={topY} />

      <CameraRig preset={preset} topY={topY} controlsRef={controlsRef} />

      {ortho ? (
        <OrthographicCamera makeDefault position={[42, topY + 18, 42]} zoom={12} />
      ) : (
        <PerspectiveCamera makeDefault fov={42} position={[42, topY + 18, 42]} />
      )}
      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        minDistance={20}
        maxDistance={160}
        maxPolarAngle={Math.PI / 2.05}
        target={[0, camTarget, 0]}
      />
    </>
  );
}

/* ============================================================== toolbar UI */
function Toolbar({
  wireframe,
  setWireframe,
  preset,
  setPreset,
  ortho,
  setOrtho,
}: {
  wireframe: boolean;
  setWireframe: (v: boolean) => void;
  preset: CameraPreset;
  setPreset: (p: CameraPreset) => void;
  ortho: boolean;
  setOrtho: (v: boolean) => void;
}) {
  const presets: { id: CameraPreset; label: string }[] = [
    { id: 'iso', label: 'Isometric' },
    { id: 'front', label: 'Front Elev.' },
    { id: 'top', label: 'Top Plan' },
    { id: 'orbit', label: 'Free Orbit' },
  ];
  return (
    <div className="pointer-events-none absolute left-3 top-3 z-10 flex flex-col gap-2">
      <div className="pointer-events-auto rounded-sm border border-navy bg-ice/95 p-2 shadow-blueprint-sm">
        <div className="mb-1 font-mono text-[10px] font-bold uppercase tracking-widest text-navy/70">
          Render
        </div>
        <div className="flex gap-1">
          <button
            onClick={() => setWireframe(false)}
            className={`rounded-sm border px-2 py-1 font-mono text-[11px] ${
              !wireframe ? 'border-navy bg-navy text-ice' : 'border-navy bg-white text-navy'
            }`}
          >
            Solid Mass
          </button>
          <button
            onClick={() => setWireframe(true)}
            className={`rounded-sm border px-2 py-1 font-mono text-[11px] ${
              wireframe ? 'border-navy bg-navy text-ice' : 'border-navy bg-white text-navy'
            }`}
          >
            X-Ray
          </button>
        </div>
      </div>

      <div className="pointer-events-auto rounded-sm border border-navy bg-ice/95 p-2 shadow-blueprint-sm">
        <div className="mb-1 font-mono text-[10px] font-bold uppercase tracking-widest text-navy/70">
          Camera
        </div>
        <div className="flex flex-col gap-1">
          {presets.map((p) => (
            <button
              key={p.id}
              onClick={() => setPreset(p.id)}
              className={`rounded-sm border px-2 py-1 text-left font-mono text-[11px] ${
                preset === p.id ? 'border-navy bg-navy text-ice' : 'border-navy bg-white text-navy'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <button
          onClick={() => setOrtho(!ortho)}
          className="mt-1 w-full rounded-sm border border-navy bg-white px-2 py-1 font-mono text-[11px] text-navy"
        >
          {ortho ? 'Perspective' : 'Orthographic'}
        </button>
      </div>
    </div>
  );
}

/* =============================================================== exported */
export default function Building3DView(props: Building3DViewProps) {
  const [wireframe, setWireframe] = useState(false);
  const [preset, setPreset] = useState<CameraPreset>('iso');
  const [ortho, setOrtho] = useState(false);

  return (
    <div className="relative h-full w-full overflow-hidden bg-navy">
      <Canvas
        dpr={[1, 2]}
        gl={{ antialias: true, alpha: false }}
        onPointerMissed={() => props.onSelectFloor(null)}
      >
        <Scene {...props} wireframe={wireframe} preset={preset} ortho={ortho} />
      </Canvas>

      <Toolbar
        wireframe={wireframe}
        setWireframe={setWireframe}
        preset={preset}
        setPreset={setPreset}
        ortho={ortho}
        setOrtho={setOrtho}
      />

      {/* corner blueprint stamp */}
      <div className="pointer-events-none absolute bottom-3 right-3 z-10 rounded-sm border border-ice/40 bg-navy/70 px-2 py-1 font-mono text-[10px] uppercase tracking-widest text-ice/80">
        Atlas · CAD Viewport
      </div>
    </div>
  );
}
