import { Html, useAnimations, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useUI } from "../store";
import { ITEM_Y } from "../sim/constants";
import type { Game } from "../sim/game";
import { CHARACTERS, applyWorkerPalette, fitObject, skinForCharacter } from "./models";
import { PLAYER_COLORS, runtime } from "./runtime";
import { CleaningView } from "./CleaningView";
import { targetTexture } from "./textures";

const CLEANING_CLIP = "interact-both";

function pickClip(p: Game["players"][number], names: Set<string>, fallback: string): string {
  if (p.stunT > 0 && names.has("fall")) return "fall";
  if (p.cleaning && names.has(CLEANING_CLIP)) return CLEANING_CLIP;
  if (p.working && names.has("interact-right")) return "interact-right";
  if (p.dashT > 0 && names.has("sprint")) return "sprint";
  if (p.moving) return names.has("walk") ? "walk" : fallback;
  if (p.held && names.has("holding-both")) return "holding-both";
  return names.has("idle") ? "idle" : fallback;
}

function PlayerView({ idx }: { idx: number }) {
  const { scene, animations } = useGLTF(
    CHARACTERS[idx % CHARACTERS.length] ?? CHARACTERS[0] ?? "",
  ) as unknown as { scene: THREE.Group; animations: THREE.AnimationClip[] };
  const fitted = useMemo(() => fitObject(scene, { height: 1.25 }, true), [scene]);
  const character = useMemo(() => {
    applyWorkerPalette(fitted.object, skinForCharacter(idx));
    return fitted.object;
  }, [fitted, idx]);
  const root = useRef<THREE.Group>(null);
  const innerRef = useRef<THREE.Object3D>(fitted.inner);
  innerRef.current = fitted.inner;
  const { actions, names, mixer } = useAnimations(animations, innerRef);
  const nameSet = useMemo(() => new Set(names), [names]);
  const fallbackClip = names[0] ?? "";
  const hasCleaningClip = nameSet.has(CLEANING_CLIP);
  const hasSittingClip = nameSet.has("sitting");
  const current = useRef<string>("");
  const lastLabelVisible = useRef(true);
  const bones = useMemo(() => {
    const result = new Map<string, THREE.Bone>();
    character.traverse((o) => {
      if (o instanceof THREE.Bone) result.set(o.name, o);
    });
    return result;
  }, [character]);
  const yaw = useRef(Math.PI);
  const name = useUI((s) => s.onlineRun?.config.names[idx] ?? s.progress.names[idx]);
  const label = useRef<HTMLSpanElement>(null);
  const showLabel = useUI((s) => !s.paused && !s.tutorial && s.screen === "game");
  const color = PLAYER_COLORS[idx] ?? "#ffffff";

  useEffect(() => {
    const a = actions["idle"];
    a?.reset().play();
    current.current = "idle";
  }, [actions]);

  useFrame((_, delta) => {
    const g = runtime.game;
    const p = g?.players[idx];
    const o = root.current;
    if (!p || !o) return;
    const worker = g?.logistics.workers[idx];
    const seated = worker?.vehicle === "caminhao";
    const uiState = useUI.getState();
    const viewPlayer = uiState.viewPlayer;
    const viewingVehicle = Boolean(g?.logistics.workers[viewPlayer]?.vehicle);
    o.position.set(p.pos.x, seated ? 0.42 : 0, p.pos.z);
    const vis =
      worker?.vehicle === "empilhadeira"
        ? false
        : g?.level.mode !== "warehouse" ||
          idx !== viewPlayer ||
          viewingVehicle ||
          Boolean(p.cleaning);
    if (o.visible !== vis) o.visible = vis;
    if (label.current && lastLabelVisible.current !== vis) {
      lastLabelVisible.current = vis;
      label.current.style.display = vis ? "" : "none";
    }
    character.scale.setScalar(seated ? 0.7 : 1);
    character.rotation.x = p.cleaning && !hasCleaningClip ? 0.35 : seated ? -0.12 : 0;
    mixer.timeScale = uiState.paused || uiState.tutorial ? 0 : 1;
    const targetYaw = Math.atan2(p.facing.x, p.facing.z);
    let d = targetYaw - yaw.current;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    yaw.current += d * (1 - Math.exp(-18 * Math.min(delta, 0.05)));
    o.rotation.y = yaw.current;
    const clip = seated && hasSittingClip ? "sitting" : pickClip(p, nameSet, fallbackClip);
    if (clip !== current.current) {
      actions[current.current]?.fadeOut(0.12);
      const a = actions[clip];
      if (a) {
        a.reset().fadeIn(0.12).play();
        if (clip === "fall") {
          a.setLoop(THREE.LoopOnce, 1);
          a.clampWhenFinished = true;
        }
      }
      current.current = clip;
    }
    if (seated || (p.cleaning && !hasCleaningClip)) {
      const torso = bones.get("torso");
      const left = bones.get("arm-left");
      const right = bones.get("arm-right");
      const legL = bones.get("leg-left");
      const legR = bones.get("leg-right");
      if (torso) torso.rotation.x = p.cleaning ? 0.4 : -0.12;
      const scrub = p.cleaning ? Math.sin(p.cleaning.progress * Math.PI * 6) * 0.15 : 0;
      if (left) left.rotation.x = -0.65 + scrub;
      if (right) right.rotation.x = -0.65 + scrub;
      if (seated) {
        if (legL) legL.rotation.x = -1.2;
        if (legR) legR.rotation.x = -1.2;
      }
    }
    const walk = actions["walk"];
    if (walk) walk.timeScale = Math.max(0.6, Math.hypot(p.vel.x, p.vel.z) / 3.2);
  });

  return (
    <group ref={root}>
      <primitive object={character} />
      {!hasCleaningClip && <CleaningView index={idx} />}
      <mesh position={[0, 1.62, 0]}>
        <octahedronGeometry args={[0.1, 0]} />
        <meshStandardMaterial color="#ebcb82" roughness={0.8} />
      </mesh>
      {showLabel && (
        <Html position={[0, 1.9, 0]} center zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
          <span
            ref={label}
            className="whitespace-nowrap rounded-sm border bg-background/80 px-1.5 py-px text-[11px] font-semibold text-foreground"
            style={{ borderColor: color }}
          >
            {name}
          </span>
        </Html>
      )}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <ringGeometry args={[0.34, 0.43, 32]} />
        <meshBasicMaterial color={color} transparent opacity={0.9} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.021, 0.48]}>
        <circleGeometry args={[0.06, 3]} />
        <meshBasicMaterial color={color} />
      </mesh>
    </group>
  );
}

function TargetMarker({ idx }: { idx: number }) {
  const ref = useRef<THREE.Mesh>(null);
  const tex = useMemo(() => targetTexture(), []);
  useFrame((state) => {
    const g = runtime.game;
    const p = g?.players[idx];
    const m = ref.current;
    if (!g || !p || !m) return;
    if (p.target < 0 || g.phase !== "playing") {
      if (m.visible) m.visible = false;
      return;
    }
    const t = g.tiles[p.target];
    if (!t) return;
    if (!m.visible) m.visible = true;
    const y = (ITEM_Y[t.kind] ?? 0.5) + 0.015;
    m.position.set(t.x, y, t.z);
    const s = 1 + Math.sin(state.clock.elapsedTime * 6) * 0.03;
    m.scale.set(s, s, s);
  });
  return (
    <mesh ref={ref} rotation={[-Math.PI / 2, 0, 0]} renderOrder={5}>
      <planeGeometry args={[0.98, 0.98]} />
      <meshBasicMaterial
        map={tex}
        color={PLAYER_COLORS[idx] ?? "#ffffff"}
        transparent
        depthWrite={false}
      />
    </mesh>
  );
}

export function PlayersView({ count }: { count: number }) {
  return (
    <group>
      {Array.from({ length: count }, (_, i) => (
        <group key={i}>
          <PlayerView idx={i} />
          <TargetMarker idx={i} />
        </group>
      ))}
    </group>
  );
}
