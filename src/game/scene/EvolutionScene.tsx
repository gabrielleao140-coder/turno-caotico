import { Sparkles } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { requiredEpi } from "../epi";
import type { LightZone } from "../lighting";
import { manualTime, type Game } from "../sim/game";
import type { DockCycle } from "../sim/evolution";
import type { Tile } from "../sim/types";
import { MODELS, useFitted } from "./models";
import { signTexture } from "./textures";
import { runtime } from "./runtime";
import { useUI } from "../store";

// Shared scene palette; no DOM style colours are introduced here.
const PALETTE = {
  metal: "#879da4",
  dark: "#263035",
  cyan: "#39dacf",
  red: "#ff463d",
  white: "#effbff",
  yellow: "#f5c518",
  shade: "#05070a",
};

const BAR_BG = new THREE.PlaneGeometry(0.58, 0.11);
const BAR_FG = new THREE.PlaneGeometry(0.52, 0.065);
const BAR_BG_MAT = new THREE.MeshBasicMaterial({ color: "#15181b", depthTest: false });
const BAR_FG_MATS = new Map<string, THREE.MeshBasicMaterial>();
function barFgMat(color: string) {
  let m = BAR_FG_MATS.get(color);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color, depthTest: false });
    BAR_FG_MATS.set(color, m);
  }
  return m;
}

const LAMP_GEO = new THREE.BoxGeometry(0.6, 0.05, 0.16);
const SHADE_GEO = new THREE.CircleGeometry(1.25, 16);
const PANEL_BOX_GEO = new THREE.BoxGeometry(0.2, 0.3, 0.07);
const PANEL_BOX_MAT = new THREE.MeshStandardMaterial({
  color: PALETTE.metal,
  emissive: PALETTE.cyan,
  emissiveIntensity: 0.35,
});
const RING_GEO = new THREE.RingGeometry(0.42, 0.46, 20);
const WARN_GEO = new THREE.PlaneGeometry(0.65, 0.24);

function CircularProgress({
  fraction,
  position,
  color = PALETTE.cyan,
}: {
  fraction: () => number;
  position: [number, number, number];
  color?: string;
}) {
  const root = useRef<THREE.Group>(null);
  const fill = useRef<THREE.Mesh>(null);
  const mat = useMemo(() => barFgMat(color), [color]);
  useFrame(({ camera }) => {
    if (!root.current || !fill.current) return;
    const f = Math.min(1, fraction());
    const vis = f > 0;
    if (root.current.visible !== vis) root.current.visible = vis;
    if (vis) {
      root.current.quaternion.copy(camera.quaternion);
      const clamped = Math.max(0.01, f);
      fill.current.scale.x = clamped;
      fill.current.position.x = -0.26 * (1 - clamped);
    }
  });
  return (
    <group ref={root} position={position} visible={false}>
      <mesh geometry={BAR_BG} material={BAR_BG_MAT} />
      <mesh ref={fill} geometry={BAR_FG} material={mat} position={[0, 0, 0.001]} />
    </group>
  );
}
function Luminaire({ zone, lowFx }: { zone: LightZone; lowFx: boolean }) {
  const lamp = useRef<THREE.MeshStandardMaterial>(null);
  const shade = useRef<THREE.MeshBasicMaterial>(null);
  const lastValue = useRef(-1);
  const lastBlackout = useRef<boolean | null>(null);
  const blinkingRef = useRef(false);
  const [blinking, setBlinking] = useState(false);
  useFrame(({ clock }, dt) => {
    const g = runtime.game;
    if (!g) return;
    const current = g.extra.zones[zone.id];
    if (!current) return;
    const blackout = g.extra.blackout > 0;
    const value = blackout
      ? 0.12
      : current.state === "acesa"
        ? 1
        : current.state === "apagada"
          ? 0.08
          : current.state === "fraca"
            ? 0.35
            : g.extra.reduced
              ? 0.6
              : 0.55 + Math.sin(clock.elapsedTime * 8) * 0.25;
    if (lamp.current) {
      if (value !== lastValue.current) {
        lastValue.current = value;
        lamp.current.emissiveIntensity = value * 2;
      }
      if (blackout !== lastBlackout.current) {
        lastBlackout.current = blackout;
        lamp.current.color.set(blackout ? PALETTE.red : PALETTE.white);
        lamp.current.emissive.set(blackout ? PALETTE.red : PALETTE.white);
      }
    }
    if (shade.current) {
      const targetOpacity = (1 - value) * 0.55;
      if (Math.abs(targetOpacity - shade.current.opacity) > 0.002) {
        shade.current.opacity += (targetOpacity - shade.current.opacity) * Math.min(1, dt * 4);
      } else if (shade.current.opacity !== targetOpacity) {
        shade.current.opacity = targetOpacity;
      }
    }
    const nextBlink = !lowFx && !g.extra.reduced && current.state === "piscando";
    if (nextBlink !== blinkingRef.current) {
      blinkingRef.current = nextBlink;
      setBlinking(nextBlink);
    }
  });
  return (
    <group position={[zone.x, 0, zone.z]}>
      <mesh geometry={LAMP_GEO} position={[0, 2.65, 0]}>
        <meshStandardMaterial
          ref={lamp}
          color={PALETTE.white}
          emissive={PALETTE.white}
          emissiveIntensity={2}
        />
      </mesh>
      <mesh geometry={SHADE_GEO} position={[0, 2.1, 0]} rotation-x={-Math.PI / 2} renderOrder={12}>
        <meshBasicMaterial
          ref={shade}
          color={PALETTE.shade}
          transparent
          opacity={0}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh geometry={PANEL_BOX_GEO} material={PANEL_BOX_MAT} position={[0, 0.5, 0.65]} />
      {blinking && (
        <group position={[0, 2.7, 0]}>
          <Sparkles count={4} scale={0.5} speed={1.5} size={3} color={PALETTE.yellow} />
        </group>
      )}
      <CircularProgress
        position={[0, 1.1, 0.65]}
        fraction={() => (runtime.game?.extra.zones[zone.id]?.repair ?? 0) / 2}
      />
    </group>
  );
}
function StationJuice({ tile, lowFx }: { tile: Tile; lowFx: boolean }) {
  const warning = useRef<THREE.Group>(null);
  const glow = useRef<THREE.MeshStandardMaterial>(null);
  const lastGlow = useRef(-1);
  const workingRef = useRef(false);
  const [working, setWorking] = useState(false);
  const slot = requiredEpi(tile.kind);
  const icon = useMemo(
    () =>
      signTexture(
        slot === "luvas" ? "LUVAS" : slot === "mascara" ? "MÁSCARA" : "BOTAS",
        PALETTE.dark,
        PALETTE.yellow,
      ),
    [slot],
  );
  useFrame(({ camera, clock }) => {
    const g = runtime.game;
    if (!g) return;
    const isWorking = tile.state === "working";
    if (isWorking !== workingRef.current) {
      workingRef.current = isWorking;
      setWorking(isWorking);
    }
    if (warning.current) {
      const showWarn = Boolean(
        slot &&
        g.players.some(
          (p) =>
            Math.hypot(p.pos.x - tile.x, p.pos.z - tile.z) < 1.5 &&
            !g.extra.workers[p.id]?.equipment[slot],
        ),
      );
      if (warning.current.visible !== showWarn) warning.current.visible = showWarn;
      if (showWarn) warning.current.quaternion.copy(camera.quaternion);
    }
    if (glow.current) {
      const nextGlow = isWorking
        ? g.extra.reduced
          ? 0.6
          : 1.4 + Math.sin(clock.elapsedTime * 4) * 0.3
        : 0.1;
      if (nextGlow !== lastGlow.current) {
        lastGlow.current = nextGlow;
        glow.current.emissiveIntensity = nextGlow;
      }
    }
  });
  return (
    <group position={[tile.x, 0, tile.z]}>
      <CircularProgress
        position={[0.4, 1.9, 0]}
        fraction={() => (tile.state === "working" ? tile.progress / manualTime(tile) : 0)}
      />
      <mesh geometry={RING_GEO} position={[0, 0.93, 0]} rotation-x={-Math.PI / 2}>
        <meshStandardMaterial
          ref={glow}
          color={PALETTE.cyan}
          emissive={PALETTE.cyan}
          emissiveIntensity={0.1}
        />
      </mesh>
      {slot && (
        <group ref={warning} position={[0, 2.3, 0]} visible={false}>
          <mesh geometry={WARN_GEO}>
            <meshBasicMaterial map={icon} transparent depthTest={false} />
          </mesh>
        </group>
      )}
      {!lowFx && working && (tile.kind === "weld" || tile.kind === "press") && (
        <group position={[0, 1.4, 0]}>
          <Sparkles
            count={runtime.game?.extra.reduced ? 4 : 8}
            scale={[0.6, tile.kind === "press" ? 0.9 : 0.4, 0.6]}
            speed={tile.kind === "press" ? 0.4 : 2}
            size={tile.kind === "press" ? 5 : 3}
            opacity={tile.kind === "press" ? 0.3 : 1}
            color={tile.kind === "press" ? PALETTE.white : PALETTE.yellow}
          />
        </group>
      )}
    </group>
  );
}
function BoxPart({
  position,
  size,
  color = PALETTE.metal,
}: {
  position: [number, number, number];
  size: [number, number, number];
  color?: string;
}) {
  return (
    <mesh position={position} castShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={0.45} metalness={0.4} />
    </mesh>
  );
}
function Vehicle({
  game,
  dock,
  index,
  lowFx,
}: {
  game: Game;
  dock: DockCycle;
  index: number;
  lowFx: boolean;
}) {
  const fitted = useFitted(MODELS.truck, { footprint: 2.6 });
  const truck = useMemo(() => fitted.object.clone(true), [fitted]);
  const root = useRef<THREE.Group>(null);
  const scanner = useRef<THREE.Mesh>(null);
  const confettiRef = useRef(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const tile = game.tiles[dock.tile];
  const modal = game.level.logistics?.modal ?? "rodoviario";
  const sign = useMemo(
    () => signTexture(`${dock.name.toUpperCase()} · IoT`, PALETTE.dark, PALETTE.cyan),
    [dock.name],
  );
  useFrame(() => {
    const g = runtime.game;
    const d = g?.extra.docks[index];
    if (!root.current || !d) return;
    // Yard-only route: reverse in from the outer lane (+x), drive straight out to +x. Never toward the hall.
    const off =
      d.phase === "departing"
        ? Math.max(0, 2 - d.left) * 5
        : d.phase === "arriving"
          ? Math.max(0, d.left) * 5
          : 0;
    root.current.position.x = off;
    const vis = d.active && off < 9;
    if (root.current.visible !== vis) root.current.visible = vis;
    if (scanner.current) {
      const scanVis = d.phase === "boarding";
      if (scanner.current.visible !== scanVis) scanner.current.visible = scanVis;
    }
    const nextConfetti = d.phase === "departing" && d.left > 1.2 && !g?.extra.reduced && !lowFx;
    if (nextConfetti !== confettiRef.current) {
      confettiRef.current = nextConfetti;
      setShowConfetti(nextConfetti);
    }
  });
  if (!tile) return null;
  return (
    <group position={[tile.x + 2, 0, tile.z]}>
      <BoxPart position={[-0.5, 0.25, 0]} size={[2.6, 0.4, 0.7]} color={PALETTE.dark} />
      <mesh ref={scanner} position={[-1.1, 1.2, 0]} visible={false}>
        <boxGeometry args={[0.025, 1.3, 0.8]} />
        <meshBasicMaterial
          color={PALETTE.cyan}
          transparent
          opacity={game.extra.reduced ? 0.1 : 0.3}
          depthWrite={false}
        />
      </mesh>
      <sprite position={[-1.3, 2.6, 0]} scale={[1.25, 0.3, 1]}>
        <spriteMaterial map={sign} />
      </sprite>
      <CircularProgress
        position={[-1, 2, 0]}
        color={PALETTE.yellow}
        fraction={() => {
          const d = runtime.game?.extra.docks[index];
          return d?.phase === "boarding" ? d.left / d.window : 0;
        }}
      />
      {showConfetti && (
        <group position={[-0.7, 1.7, 0]}>
          <Sparkles count={14} scale={[2, 1.5, 1]} speed={1.5} size={5} color={PALETTE.cyan} />
        </group>
      )}
      {modal === "ferroviario" && (
        <>
          {[-0.5, 0.5].map((z) => (
            <BoxPart
              key={z}
              position={[3.4, 0.025, z]}
              size={[7, 0.05, 0.08]}
              color={PALETTE.dark}
            />
          ))}
          {Array.from({ length: 12 }, (_, i) => (
            <BoxPart
              key={i}
              position={[0.2 + i * 0.6, 0.01, 0]}
              size={[0.13, 0.03, 1.4]}
              color={PALETTE.metal}
            />
          ))}
        </>
      )}
      <group ref={root}>
        {modal === "rodoviario" ? (
          <primitive object={truck} rotation-y={Math.PI / 2} />
        ) : modal === "ferroviario" ? (
          <>
            <BoxPart
              position={[0.3, 1, 0]}
              size={[3.5, 1.5, 1.1]}
              color={index % 2 ? PALETTE.cyan : PALETTE.yellow}
            />
            {[-1, 1.4].flatMap((x) =>
              [-0.5, 0.5].map((z) => (
                <mesh key={`${x},${z}`} position={[x, 0.3, z]} rotation-x={Math.PI / 2}>
                  <cylinderGeometry args={[0.25, 0.25, 0.12, 12]} />
                  <meshStandardMaterial color={PALETTE.dark} />
                </mesh>
              )),
            )}
            <BoxPart position={[0.3, 1.85, 0]} size={[3.6, 0.15, 1.2]} color={PALETTE.dark} />
          </>
        ) : (
          <>
            <mesh position={[0.7, 1, 0]} rotation-z={Math.PI / 2}>
              <capsuleGeometry args={[0.42, 2.7, 5, 16]} />
              <meshStandardMaterial color={PALETTE.white} roughness={0.35} />
            </mesh>
            <BoxPart position={[0.5, 0.9, 0]} size={[1, 0.08, 3.5]} color={PALETTE.metal} />
            <BoxPart position={[-0.8, 1.45, 0]} size={[0.7, 0.8, 0.1]} color={PALETTE.cyan} />
            <BoxPart position={[-0.8, 1, 0]} size={[0.7, 0.08, 1.5]} color={PALETTE.cyan} />
            {[-1.1, 1.1].map((z) => (
              <mesh key={z} position={[0.7, 0.65, z]} rotation-z={Math.PI / 2}>
                <cylinderGeometry args={[0.15, 0.15, 0.7, 12]} />
                <meshStandardMaterial color={PALETTE.dark} />
              </mesh>
            ))}
            <BoxPart position={[1.75, 1.15, 0]} size={[0.2, 0.18, 0.5]} color={PALETTE.dark} />
          </>
        )}
        <mesh position={[1.4, 0.7, 0.48]}>
          <sphereGeometry args={[0.055, 8, 8]} />
          <meshStandardMaterial
            color={PALETTE.yellow}
            emissive={PALETTE.yellow}
            emissiveIntensity={2}
          />
        </mesh>
      </group>
    </group>
  );
}
export function EvolutionScene({ game, lowFx = false }: { game: Game; lowFx?: boolean }) {
  const showLabels = useUI((s) => !s.paused && s.screen === "game");
  const signs = useMemo(
    () => ({
      cabinet: signTexture("EPIs", "#15181b", PALETTE.cyan),
      panel: signTexture("Quadro elétrico", "#15181b", PALETTE.cyan),
    }),
    [],
  );
  return (
    <group>
      {game.extra.zones.map((zone) => (
        <Luminaire key={zone.id} zone={zone} lowFx={lowFx} />
      ))}
      {(!game.level.mode || game.level.mode === "production") &&
        game.tiles
          .filter((t) => ["press", "weld", "assembly", "packer", "labeler"].includes(t.kind))
          .map((t) => <StationJuice key={`${t.x},${t.z}`} tile={t} lowFx={lowFx} />)}
      {(!game.level.mode || game.level.mode === "production") &&
        game.extra.docks.map((d, i) => (
          <Vehicle key={d.tile} game={game} dock={d} index={i} lowFx={lowFx} />
        ))}
      {game.tiles
        .filter((t) => t.kind === "cabinet" || t.kind === "panel")
        .map((t) => (
          <group key={`${t.x},${t.z}`} position={[t.x, 0, t.z]}>
            <BoxPart
              position={[0, 0.7, 0]}
              size={[0.7, 1.4, 0.5]}
              color={t.kind === "cabinet" ? PALETTE.cyan : PALETTE.metal}
            />
            {showLabels && (
              <sprite
                position={[0, 1.65, 0]}
                scale={[t.kind === "cabinet" ? 0.8 : 1.05, t.kind === "cabinet" ? 0.25 : 0.33, 1]}
                renderOrder={10}
              >
                <spriteMaterial
                  map={t.kind === "cabinet" ? signs.cabinet : signs.panel}
                  depthTest={false}
                  transparent
                />
              </sprite>
            )}
          </group>
        ))}
    </group>
  );
}
