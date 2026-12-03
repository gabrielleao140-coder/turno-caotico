import { broadcastGame, getGuestLook, networkFrame } from "../network";
import { evolutionSummary } from "../sim/evolution";
import { EvolutionScene } from "./EvolutionScene";
import { LogisticsScene } from "./LogisticsScene";
import { Environment, Lightformer, PerformanceMonitor, Sparkles } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import * as THREE from "three";
import { playEvents } from "../audio";
import { clearPressed, readInputs } from "../input";
import { guideDestination } from "../sim/warehouse";
import { targetAlignmentInfo } from "../sim/logistics";
import { tileAt } from "../sim/game";
import { comboMultiplier } from "../sim/scoring";
import { nextHints } from "../sim/hints";
import { PRODUCT_LABEL } from "../sim/items";
import { type Game, drainEvents, starsOf, step, timeLeft } from "../sim/game";
import type { GameEvent } from "../sim/types";
import { useUI } from "../store";
import {
  CABIN_BASE_PITCH,
  CABIN_FOV,
  WAREHOUSE_FOV,
  clampCabinEye,
  createCabinLook,
  forkliftCabinEye,
  forkliftTiltPitch,
  smoothAngle,
  stepCabinLook,
} from "./cameraMath";
import { ForkliftView } from "./ForkliftView";
import { Fx } from "./Fx";
import { ItemsView, itemKeysOf } from "./ItemsView";
import { LevelStatic, StationModels } from "./Level";
import { PerfProbe } from "./PerfOverlay";
import { PlayersView } from "./PlayersView";
import { PostFx } from "./PostFx";
import { isPerfEnabled, runtime } from "./runtime";

const PITCH = (58 * Math.PI) / 180;
/** Camera feel: slow handheld drift + a short dolly-in when the shift opens. */
const SWAY_X = 0.05;
const SWAY_Y = 0.03;
const INTRO_PULLBACK = 0.12;
const INTRO_SECONDS = 2.2;

function CameraRig({ game }: { game: Game }) {
  const { camera, size } = useThree();
  const base = useRef(new THREE.Vector3());
  const target = useRef(new THREE.Vector3());
  const t0 = useRef<number | null>(null);
  const cabinLook = useRef(createCabinLook());
  const cabinHeading = useRef<number | null>(null);
  const tiltSmooth = useRef(0);
  const wasCabin = useRef(false);
  useLayoutEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const cx = (game.w + 3) / 2;
    const cz = (game.h - 1) / 2 + 0.3;
    const vfov = (cam.fov * Math.PI) / 180;
    const aspect = size.width / Math.max(1, size.height);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    const needW = (game.w + 7) / 2 + 1.2;
    const needH = game.h / 2 + 0.6;
    const dist = Math.max(
      needW / Math.tan(hfov / 2),
      (needH / Math.tan(vfov / 2) / Math.sin(PITCH)) * 0.95,
    );
    base.current.set(cx, Math.sin(PITCH) * dist, cz + Math.cos(PITCH) * dist);
    target.current.set(cx, 0, cz);
    cam.position.copy(base.current);
    cam.lookAt(target.current);
    cam.updateProjectionMatrix();
  }, [camera, size, game]);
  useFrame((state, delta) => {
    const cam = camera as THREE.PerspectiveCamera;
    const dt = Math.min(delta, 0.05);
    if (game.level.mode === "warehouse") {
      const ui = useUI.getState();
      const s = game.logistics;
      const online = ui.onlineRole !== null;
      const focusPlayer = online ? (game.players[ui.viewPlayer] ?? game.players[0]) : undefined;
      const focusWorker = focusPlayer ? s.workers[focusPlayer.id] : undefined;
      const vehicle = online
        ? focusWorker?.vehicle === "caminhao"
          ? s.truck
          : focusWorker?.vehicle === "empilhadeira"
            ? s.forklift
            : null
        : s.truck.driver >= 0
          ? s.truck
          : s.forklift.driver >= 0
            ? s.forklift
            : null;
      const inCabin = vehicle === s.forklift && ui.forkliftCabin;
      if (inCabin && vehicle) {
        if (!wasCabin.current) {
          cabinHeading.current = vehicle.heading;
          cabinLook.current = createCabinLook();
          tiltSmooth.current = 0;
          wasCabin.current = true;
        }
        cabinHeading.current = game.extra.reduced
          ? vehicle.heading
          : smoothAngle(cabinHeading.current ?? vehicle.heading, vehicle.heading, 11, dt);
        cabinLook.current = stepCabinLook(cabinLook.current, runtime.lookX, runtime.lookY, dt);
        const targetTilt = forkliftTiltPitch(vehicle.forkHeight, game.extra.reduced);
        tiltSmooth.current = game.extra.reduced
          ? 0
          : tiltSmooth.current + (targetTilt - tiltSmooth.current) * (1 - Math.exp(-8 * dt));

        const rawEye = forkliftCabinEye(vehicle.x, vehicle.z, cabinHeading.current);
        const safeEye = clampCabinEye(vehicle.x, vehicle.z, rawEye.x, rawEye.z, (tx, tz) => {
          const t = tileAt(game, tx, tz);
          return !t || t.kind === "wall" || t.kind === "counter";
        });
        cam.position.set(safeEye.x, rawEye.y, safeEye.z);

        const viewYaw = cabinHeading.current + cabinLook.current.yaw;
        const viewPitch = Math.max(
          -1.1,
          Math.min(1.1, CABIN_BASE_PITCH + cabinLook.current.pitch + tiltSmooth.current),
        );
        target.current.set(
          safeEye.x + Math.sin(viewYaw) * Math.cos(viewPitch) * 5,
          rawEye.y + Math.sin(viewPitch) * 5,
          safeEye.z + Math.cos(viewYaw) * Math.cos(viewPitch) * 5,
        );
        cam.lookAt(target.current);
        if (cam.fov !== CABIN_FOV || cam.near !== 0.05 || cam.far !== 400) {
          cam.fov = CABIN_FOV;
          cam.near = 0.05;
          cam.far = 400;
          cam.updateProjectionMatrix();
        }
        return;
      }

      wasCabin.current = false;
      cabinHeading.current = null;
      tiltSmooth.current = 0;
      const focus = online ? focusPlayer : vehicle ? game.players[vehicle.driver] : game.players[0];
      const w = focus ? s.workers[focus.id] : undefined;
      const guestLook =
        ui.onlineRole === "guest" && focus?.id === 1 && !vehicle ? getGuestLook() : null;
      const yaw = vehicle ? vehicle.heading : (guestLook?.yaw ?? w?.yaw ?? 0);
      const pitch = vehicle ? 0 : (guestLook?.pitch ?? w?.pitch ?? 0);
      const px = vehicle ? vehicle.x : (focus?.pos.x ?? 0);
      const pz = vehicle ? vehicle.z : (focus?.pos.z ?? 0);
      const fx = Math.sin(yaw);
      const fz = vehicle ? Math.cos(yaw) : -Math.cos(yaw);
      let distance = vehicle ? (vehicle === s.truck ? 4.2 : 3) : focus?.cleaning ? 2 : 0;
      if (distance > 0) {
        for (let d = 0.35; d < distance; d += 0.15) {
          const t = tileAt(game, Math.round(px - fx * d), Math.round(pz - fz * d));
          if (!t || t.kind === "wall" || t.kind === "counter") {
            distance = Math.max(0.3, d - 0.2);
            break;
          }
        }
      }
      base.current.set(
        px - fx * distance,
        vehicle ? 2.65 : focus?.cleaning ? 2.2 : 1.42,
        pz - fz * distance,
      );
      cam.position.lerp(base.current, 1 - Math.exp(-12 * dt));
      target.current.set(
        px + fx * Math.cos(pitch) * 5,
        (vehicle ? 1.1 : 1.42) + Math.sin(pitch) * 5,
        pz + fz * Math.cos(pitch) * 5,
      );
      cam.lookAt(target.current);
      if (cam.fov !== WAREHOUSE_FOV || cam.near !== 0.08 || cam.far !== 400) {
        cam.fov = WAREHOUSE_FOV;
        cam.near = 0.08;
        cam.far = 400;
        cam.updateProjectionMatrix();
      }
      return;
    }
    if (cam.fov !== 34 || cam.far !== 350) {
      cam.fov = 34;
      cam.near = 0.5;
      cam.far = 350;
      cam.updateProjectionMatrix();
    }
    const t = state.clock.elapsedTime;
    if (t0.current === null) t0.current = t;
    const k = Math.min(1, (t - t0.current) / INTRO_SECONDS);
    const ease = 1 - Math.pow(1 - k, 3);
    const pull = 1 + INTRO_PULLBACK * (1 - ease);
    const b = base.current;
    const tg = target.current;
    camera.position.set(
      tg.x +
        (b.x - tg.x) * pull +
        (game.extra.reduced
          ? 0
          : Math.sin(t * 0.23) * SWAY_X + Math.sin(t * 80) * game.extra.pressShake * 0.15),
      tg.y + (b.y - tg.y) * pull + (game.extra.reduced ? 0 : Math.sin(t * 0.31 + 1.3) * SWAY_Y),
      tg.z + (b.z - tg.z) * pull,
    );
    camera.lookAt(tg);
  });
  return null;
}

/** Floating dust in the hall light — kept dim so it never reaches the bloom threshold. */
function Dust({ game, lowFx }: { game: Game; lowFx: boolean }) {
  return (
    <Sparkles
      count={lowFx || game.extra.reduced ? 8 : 20}
      position={[(game.w - 1) / 2, 1.3, (game.h - 1) / 2]}
      scale={[game.w, 2.2, game.h]}
      size={2.2}
      speed={0.18}
      opacity={0.35}
      noise={0.6}
      color="#ffe3b8"
    />
  );
}

function toast(
  e: GameEvent,
  push: (t: string, tone: "good" | "bad" | "warn" | "info" | "vip") => void,
  state: { lastReject: number },
) {
  switch (e.type) {
    case "deliver": {
      const m = comboMultiplier(e.combo);
      push(
        `+${e.points} ${PRODUCT_LABEL[e.product]}${m > 1 ? ` · combo ×${m}` : ""}`,
        e.vip ? "vip" : "good",
      );
      break;
    }
    case "expire":
      push(`Pedido de ${PRODUCT_LABEL[e.product]} perdido · −10`, "bad");
      break;
    case "wrong":
      push(`${e.reason} · −5`, "bad");
      break;
    case "jam":
      push("Prensa travou! Leve a sucata à lixeira", "warn");
      break;
    case "warn":
      push("Carcaça pronta — tire da prensa!", "warn");
      break;
    case "oil":
      push("Vazamento de óleo! Piso escorregadio", "warn");
      break;
    case "outage":
      push(
        e.on ? "Queda de energia no recebimento!" : "Energia restabelecida",
        e.on ? "warn" : "info",
      );
      break;
    case "order":
      if (e.vip) push("Pedido VIP! Prazo curtíssimo", "vip");
      break;
    case "trash":
      push("Desperdício na lixeira · −5", "bad");
      break;
    case "hit": {
      const s = useUI.getState();
      const hitName = s.onlineRun?.config.names[e.player] ?? s.progress.names[e.player];
      push(`${hitName} atropelado pela empilhadeira!`, "warn");
      break;
    }
    case "reject": {
      const now = performance.now();
      if (now - state.lastReject > 1500) {
        state.lastReject = now;
        push(e.reason, "info");
      }
      break;
    }
    case "start":
      push("Turno iniciado!", "info");
      break;
  }
}

function Stepper({ game }: { game: Game }) {
  const hudT = useRef(0);
  const ver = useRef(-1);
  const cargoVer = useRef(-1);
  const st = useRef({ lastReject: 0 });
  const finished = useRef(false);
  useFrame((_, delta) => {
    const ui = useUI.getState();
    if (ui.paused || ui.tutorial || ui.screen !== "game" || ui.onlineDisconnected) {
      if (document.pointerLockElement) document.exitPointerLock();
      clearPressed();
      return;
    }
    const dt = Math.min(delta, 0.05);
    const inputs = readInputs(game.players.length);
    runtime.lookX = inputs[0]?.lookX ?? 0;
    runtime.lookY = inputs[0]?.lookY ?? 0;
    const onlineRole = ui.onlineRole;
    const localToggle =
      onlineRole !== null
        ? Boolean(inputs[0]?.cameraToggle)
        : inputs.some((inp) => inp.cameraToggle);
    const viewingForklift =
      game.level.mode === "warehouse" &&
      (onlineRole !== null
        ? game.logistics.workers[ui.viewPlayer]?.vehicle === "empilhadeira"
        : game.logistics.truck.driver < 0 && game.logistics.forklift.driver >= 0);
    if (viewingForklift && localToggle) ui.toggleForkliftCabin();
    if (!networkFrame(game, inputs, dt)) step(game, dt, inputs);
    broadcastGame(game);
    const events = drainEvents(game);
    if (events.length) {
      playEvents(events);
      for (const e of events) toast(e, ui.pushToast, st.current);
    }
    if (game.itemsVersion !== ver.current || game.logistics.cargo.length !== cargoVer.current) {
      ver.current = game.itemsVersion;
      cargoVer.current = game.logistics.cargo.length;
      useUI.setState({ itemKeys: productionItemKeys(game) });
    }
    hudT.current -= dt;
    if (hudT.current <= 0 || game.phase === "ended") {
      hudT.current = 0.1;
      if (game.level.mode !== "warehouse" && ui.bankedCoins !== game.extra.coins) {
        ui.bankCoins(game.extra.coins);
      }
      const prev = ui.hud;
      const nextTimeLeft = Math.floor(timeLeft(game));
      const nextCountdown = Math.max(1, Math.ceil(game.countdown));
      const nextEvo = evolutionSummary(game);
      const evolution = sameEvolution(prev.evolution, nextEvo) ? prev.evolution : nextEvo;
      const nextDocks = game.extra.docks.map((d) => ({
        name: d.name,
        phase: d.phase,
        left: Math.max(0, d.left),
        active: d.active,
      }));
      const docks = sameDocks(prev.docks, nextDocks) ? prev.docks : nextDocks;
      const online = ui.onlineRole !== null;
      const jackOwner = game.logistics.jacks.find((j) => j.owner >= 0)?.owner;
      const focusId = online
        ? ui.viewPlayer
        : game.logistics.truck.driver >= 0
          ? game.logistics.truck.driver
          : game.logistics.forklift.driver >= 0
            ? game.logistics.forklift.driver
            : (jackOwner ?? 0);
      const focusWorker = game.logistics.workers[focusId];
      const jackUsed =
        focusWorker && focusWorker.jack >= 0 ? game.logistics.jacks[focusWorker.jack] : undefined;
      const carriedId =
        focusWorker?.vehicle === "empilhadeira"
          ? game.logistics.forklift.cargo
          : jackUsed
            ? jackUsed.cargo
            : -1;
      const carriedCargo =
        carriedId >= 0 ? game.logistics.cargo.find((c) => c.id === carriedId) : undefined;
      const alignInfo = game.level.mode === "warehouse" ? targetAlignmentInfo(game, focusId) : null;
      const rawLogistics =
        game.level.mode && game.level.mode !== "production"
          ? {
              mode: game.logistics.mode,
              stage: game.logistics.stage,
              stored: game.logistics.stored,
              expedited: game.logistics.expedited,
              distributed: game.logistics.distributed,
              routeProgress: game.logistics.routeProgress,
              firstPerson:
                game.level.mode === "warehouse" &&
                (!focusWorker?.vehicle ||
                  (focusWorker.vehicle === "empilhadeira" && ui.forkliftCabin)),
              blue: game.logistics.delivery.truckCargo.filter(
                (id) => game.logistics.delivery.orders[id]?.color === "azul",
              ).length,
              orange: game.logistics.delivery.truckCargo.filter(
                (id) => game.logistics.delivery.orders[id]?.color === "laranja",
              ).length,
              forkHeight:
                focusWorker?.vehicle === "empilhadeira" ? game.logistics.forklift.forkHeight : null,
              vehicleSpeed:
                focusWorker?.vehicle === "empilhadeira"
                  ? Math.abs(game.logistics.forklift.speed)
                  : focusWorker?.vehicle === "caminhao"
                    ? Math.abs(game.logistics.truck.speed)
                    : null,
              carriedProduct: carriedCargo?.product ?? null,
              carriedDest: carriedCargo?.destColor ?? null,
              jackProduct: jackUsed?.product ?? null,
              aligned: alignInfo?.aligned ?? false,
              guide: guideDestination(
                game,
                online
                  ? ui.viewPlayer
                  : game.logistics.truck.driver >= 0
                    ? game.logistics.truck.driver
                    : 0,
              ),
              pointerLocked: Boolean(document.pointerLockElement),
            }
          : undefined;
      const logistics = sameLogistics(prev.logistics, rawLogistics) ? prev.logistics : rawLogistics;
      const orders = sameOrders(prev.orders, game.orders)
        ? prev.orders
        : game.orders.map((o) => ({ ...o }));
      const rawHints = nextHints(game, online ? ui.viewPlayer : undefined, online);
      const hints = sameHints(prev.hints, rawHints) ? prev.hints : rawHints;

      if (
        evolution !== prev.evolution ||
        docks !== prev.docks ||
        logistics !== prev.logistics ||
        nextTimeLeft !== prev.timeLeft ||
        game.score !== prev.score ||
        game.combo !== prev.combo ||
        game.phase !== prev.phase ||
        nextCountdown !== prev.countdown ||
        orders !== prev.orders ||
        game.outage !== prev.outage ||
        game.door.open !== prev.doorOpen ||
        hints !== prev.hints
      ) {
        useUI.setState({
          hud: {
            evolution,
            docks,
            logistics,
            timeLeft: nextTimeLeft,
            score: game.score,
            combo: game.combo,
            phase: game.phase,
            countdown: nextCountdown,
            orders,
            outage: game.outage,
            doorOpen: game.door.open,
            hints,
          },
        });
      }
    }
    if (game.phase === "ended" && !finished.current) {
      finished.current = true;
      setTimeout(
        () =>
          ui.finish({
            evolution: evolutionSummary(game),
            score: game.score,
            stars: starsOf(game),
            thresholds: game.level.stars,
            stats: {
              ...game.stats,
              deliveredByProduct: { ...game.stats.deliveredByProduct },
            },
            levelName: `${game.level.id} · ${game.level.name}`,
          }),
        900,
      );
    }
  }, -1);
  return null;
}

function DebugScene() {
  const { scene } = useThree();
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as { __scene: THREE.Scene }).__scene = scene;
  }, [scene]);
  return null;
}

function ReadySignal({ wrapper }: { wrapper: React.RefObject<HTMLDivElement | null> }) {
  const done = useRef(false);
  useFrame(() => {
    if (done.current || !wrapper.current) return;
    done.current = true;
    requestAnimationFrame(() => wrapper.current && (wrapper.current.dataset["sceneReady"] = "1"));
  });
  return null;
}

function SunLight({ game }: { game: Game }) {
  const light = useRef<THREE.DirectionalLight>(null);
  const target = useRef<THREE.Object3D>(null);
  const warehouse = game.level.mode === "warehouse";
  const tx = warehouse ? (game.w - 1) / 2 : 7.5;
  const tz = warehouse ? (game.h - 1) / 2 : 4.5;
  const span = warehouse ? Math.max(game.w, game.h) * 0.65 : 12;
  useLayoutEffect(() => {
    if (light.current && target.current) light.current.target = target.current;
  }, []);
  return (
    <>
      <object3D ref={target} position={[tx, 0, tz]} />
      <directionalLight
        ref={light}
        position={[tx + 4, warehouse ? 32 : 16, tz + 10]}
        intensity={1.7}
        color="#ffe9c9"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-span}
        shadow-camera-right={span}
        shadow-camera-top={span}
        shadow-camera-bottom={-span}
        shadow-camera-near={1}
        shadow-camera-far={warehouse ? 140 : 50}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
      />
    </>
  );
}

function sameEvolution(
  a: ReturnType<typeof useUI.getState>["hud"]["evolution"],
  b: ReturnType<typeof evolutionSummary>,
): a is ReturnType<typeof evolutionSummary> {
  if (!a) return false;
  if (
    a.coins !== b.coins ||
    a.rewards !== b.rewards ||
    a.infractions !== b.infractions ||
    a.shipped !== b.shipped ||
    a.missed !== b.missed ||
    a.lightsOff !== b.lightsOff ||
    a.allLightsOn !== b.allLightsOn ||
    a.stored !== b.stored ||
    a.expedited !== b.expedited ||
    a.distributed !== b.distributed ||
    a.deliveryCompleted !== b.deliveryCompleted ||
    a.completed !== b.completed ||
    a.grade !== b.grade ||
    a.notices.length !== b.notices.length ||
    a.missions.length !== b.missions.length ||
    a.workers.length !== b.workers.length
  )
    return false;
  for (let i = 0; i < a.notices.length; i++) {
    const an = a.notices[i]!;
    const bn = b.notices[i]!;
    if (an.id !== bn.id || an.text !== bn.text || an.good !== bn.good) return false;
  }
  for (let i = 0; i < a.missions.length; i++) {
    const am = a.missions[i]!;
    const bm = b.missions[i]!;
    if (
      am.id !== bm.id ||
      am.current !== bm.current ||
      am.target !== bm.target ||
      am.complete !== bm.complete ||
      am.failed !== bm.failed
    )
      return false;
  }
  for (let i = 0; i < a.workers.length; i++) {
    const aw = a.workers[i]!;
    const bw = b.workers[i]!;
    if (
      aw.name !== bw.name ||
      aw.delivered !== bw.delivered ||
      aw.infractions !== bw.infractions ||
      aw.equipment.luvas !== bw.equipment.luvas ||
      aw.equipment.mascara !== bw.equipment.mascara ||
      aw.equipment.botas !== bw.equipment.botas
    )
      return false;
  }
  return true;
}

function sameDocks(
  a: ReturnType<typeof useUI.getState>["hud"]["docks"],
  b: NonNullable<ReturnType<typeof useUI.getState>["hud"]["docks"]>,
): a is NonNullable<ReturnType<typeof useUI.getState>["hud"]["docks"]> {
  if (!a || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const ad = a[i]!;
    const bd = b[i]!;
    if (
      ad.name !== bd.name ||
      ad.phase !== bd.phase ||
      ad.active !== bd.active ||
      Math.round(ad.left * 10) !== Math.round(bd.left * 10)
    )
      return false;
  }
  return true;
}

function sameLogistics(
  a: ReturnType<typeof useUI.getState>["hud"]["logistics"],
  b: ReturnType<typeof useUI.getState>["hud"]["logistics"],
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if (
    a.mode !== b.mode ||
    a.stage !== b.stage ||
    a.stored !== b.stored ||
    a.expedited !== b.expedited ||
    a.distributed !== b.distributed ||
    Math.round(a.routeProgress * 100) !== Math.round(b.routeProgress * 100) ||
    a.firstPerson !== b.firstPerson ||
    a.pointerLocked !== b.pointerLocked ||
    a.blue !== b.blue ||
    a.orange !== b.orange ||
    a.carriedProduct !== b.carriedProduct ||
    a.carriedDest !== b.carriedDest ||
    a.jackProduct !== b.jackProduct ||
    a.aligned !== b.aligned ||
    (a.forkHeight === null ? null : Math.round(a.forkHeight * 10)) !==
      (b.forkHeight === null ? null : Math.round(b.forkHeight * 10)) ||
    (a.vehicleSpeed === null ? null : Math.round(a.vehicleSpeed * 10)) !==
      (b.vehicleSpeed === null ? null : Math.round(b.vehicleSpeed * 10))
  )
    return false;
  if (!a.guide && !b.guide) return true;
  if (!a.guide || !b.guide) return false;
  return (
    a.guide.x === b.guide.x &&
    a.guide.z === b.guide.z &&
    a.guide.color === b.guide.color &&
    Math.round(a.guide.distance) === Math.round(b.guide.distance)
  );
}

function sameOrders(
  a: ReturnType<typeof useUI.getState>["hud"]["orders"],
  b: Game["orders"],
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const ao = a[i]!;
    const bo = b[i]!;
    if (
      ao.id !== bo.id ||
      ao.product !== bo.product ||
      ao.color !== bo.color ||
      ao.vip !== bo.vip ||
      Math.round(ao.timeLeft * 10) !== Math.round(bo.timeLeft * 10)
    )
      return false;
  }
  return true;
}

function sameHints(
  a: ReturnType<typeof useUI.getState>["hud"]["hints"],
  b: ReturnType<typeof nextHints>,
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const ah = a[i]!;
    const bh = b[i]!;
    if (ah.player !== bh.player || ah.text !== bh.text || ah.tone !== bh.tone) return false;
  }
  return true;
}

function productionItemKeys(game: Game) {
  return game.level.mode && game.level.mode !== "production"
    ? game.logistics.cargo.map((c) => String(c.id))
    : itemKeysOf();
}

function installDebug(game: Game) {
  if (!import.meta.env.DEV) return;
  (window as unknown as { __game: unknown }).__game = {
    get game() {
      return game;
    },
    get state() {
      return {
        phase: game.phase,
        time: game.time,
        score: game.score,
        combo: game.combo,
        orders: game.orders,
        players: game.players.map((p) => ({ pos: p.pos, held: p.held?.kind ?? null })),
        stats: game.stats,
      };
    },
    sim(seconds: number) {
      const dt = 1 / 60;
      for (let t = 0; t < seconds; t += dt) step(game, dt, []);
    },
  };
}

export function GameCanvas({ game }: { game: Game }) {
  const wrapper = useRef<HTMLDivElement>(null);
  const maxDpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 1.25) : 1;
  const [dpr, setDpr] = useState(maxDpr);
  const [lowFx, setLowFx] = useState(() => game.extra.reduced);
  const production = !game.level.mode || game.level.mode === "production";
  runtime.game = game;
  useEffect(() => {
    runtime.game = game;
    installDebug(game);
    return () => {
      if (runtime.game === game) runtime.game = null;
    };
  }, [game]);
  return (
    <div
      ref={wrapper}
      className="absolute inset-0 isolate z-0"
      onClick={(event) => {
        if (
          game.level.mode === "warehouse" &&
          event.target instanceof HTMLCanvasElement &&
          !useUI.getState().paused
        )
          void event.target.requestPointerLock();
      }}
    >
      <Canvas
        shadows="percentage"
        dpr={dpr}
        camera={{ fov: 34, near: 0.5, far: 400 }}
        gl={{
          antialias: false,
          powerPreference: "high-performance",
          stencil: false,
          toneMapping: THREE.ACESFilmicToneMapping,
        }}
      >
        <PerformanceMonitor
          ms={200}
          iterations={5}
          onDecline={() => {
            setDpr(0.85);
            setLowFx(true);
          }}
          onIncline={() => {
            setDpr(maxDpr);
            if (!game.extra.reduced) setLowFx(false);
          }}
          flipflops={2}
          onFallback={() => {
            setDpr(0.8);
            setLowFx(true);
          }}
        />
        <color attach="background" args={["#1d2329"]} />
        <fog
          attach="fog"
          args={[
            "#1d2329",
            game.level.mode === "warehouse" ? 68 : 180,
            game.level.mode === "warehouse" ? 175 : 320,
          ]}
        />
        <CameraRig game={game} />
        <hemisphereLight args={["#dfe9f5", "#4a4033", 0.45]} />
        <SunLight game={game} />
        <Environment resolution={64} frames={1}>
          <Lightformer
            intensity={0.9}
            position={[0, 6, 0]}
            rotation-x={Math.PI / 2}
            scale={[12, 12, 1]}
          />
          {/* overhead fluorescent tubes: long reflections on metal benches and the forklift */}
          {[-3, 0, 3].map((x) => (
            <Lightformer
              key={x}
              form="rect"
              intensity={2.2}
              color="#f4f8ff"
              position={[x, 5, 0]}
              rotation-x={Math.PI / 2}
              scale={[0.5, 10, 1]}
            />
          ))}
          <Lightformer
            intensity={0.7}
            color="#9cc7ff"
            position={[-6, 2, 2]}
            rotation-y={Math.PI / 2}
            scale={[20, 2, 1]}
          />
          <Lightformer
            intensity={0.6}
            color="#ffc78a"
            position={[6, 2, -2]}
            rotation-y={-Math.PI / 2}
            scale={[20, 2, 1]}
          />
        </Environment>
        {production ? (
          <LevelStatic game={game} />
        ) : (
          <Suspense fallback={null}>
            <LogisticsScene game={game} />
          </Suspense>
        )}
        <ForkliftView />
        <Fx game={game} />
        {production && <ItemsView />}
        <Dust game={game} lowFx={lowFx} />
        <Suspense fallback={null}>
          {production && <StationModels game={game} />}
          <EvolutionScene game={game} lowFx={lowFx} />
          <PlayersView count={game.players.length} />
          <ReadySignal wrapper={wrapper} />
        </Suspense>
        <Stepper game={game} />
        <DebugScene />
        {isPerfEnabled() && <PerfProbe />}
        <PostFx quality={lowFx || game.extra.reduced ? "baixa" : "alta"} />
      </Canvas>
    </div>
  );
}
