import { Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useCallback, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useUI } from "../store";
import { isSplitScreenActive } from "./splitLayout";
import { getGuestLook } from "../network";
import {
  MODAL_COLORS,
  MODAL_LABEL,
  targetAlignmentInfo,
  warehouseVehiclePrompt,
  type LogisticsCargo,
  type PalletJack,
} from "../sim/logistics";
import { PRODUCT_COLOR_NAME, PRODUCT_COLORS, PRODUCT_LABEL } from "../sim/items";
import type { Game } from "../sim/game";
import type { TransportModal } from "../sim/types";
import {
  BLOCK_GROUPS,
  DELIVERY_COLORS,
  DISPATCH,
  EXPEDITION_LANES,
  HALL,
  HALL_GATE,
  HALL_WALL,
  RACK_CORRIDORS,
  RACK_TILES,
  TRUCK_LANE,
  TRUCK_SPAWN,
  WAREHOUSE_COLUMNS,
  WORLD_HEIGHT,
  ZONE_LIST,
  ZONES,
  zoneCenter,
  type ZoneId,
} from "../sim/warehouseWorld";
import { concreteTexture, grainTexture, signTexture } from "./textures";
import { MODELS, useFitted } from "./models";
import { Instances, WarehouseWorld, type Part } from "./WarehouseWorld";
import { runtime } from "./runtime";

const STEEL = "#34434a";
const ORANGE = "#e8871a";
const WOOD = "#9a6840";
const BOX = "#c98a4b";

const ZONE_COLORS: Record<ZoneId, string> = {
  recebimento: MODAL_COLORS.ferroviario,
  bloco: MODAL_COLORS.aeroviario,
  portaPaletes: MODAL_COLORS.maritimo,
  expedicao: MODAL_COLORS.rodoviario,
};

function BoxPart({
  position,
  size,
  color = STEEL,
  roughness = 0.65,
}: {
  position: [number, number, number];
  size: [number, number, number];
  color?: string;
  roughness?: number;
}) {
  return (
    <mesh position={position} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial
        color={color}
        roughness={roughness}
        metalness={color === STEEL ? 0.45 : 0.05}
      />
    </mesh>
  );
}

function AreaSign({
  text,
  color,
  position,
  width = 3,
}: {
  text: string;
  color: string;
  position: [number, number, number];
  width?: number;
}) {
  const texture = useMemo(() => signTexture(text, "#263035", color), [text, color]);
  return (
    <sprite position={position} scale={[width, width * 0.25, 1]}>
      <spriteMaterial map={texture} transparent depthWrite={false} />
    </sprite>
  );
}

function WarehouseShell({ splitActive }: { splitActive: boolean }) {
  const floor = useMemo(() => concreteTexture(), []);
  const grain = useMemo(() => grainTexture([16, 10]), []);
  const hallW = HALL_WALL.east - HALL_WALL.west + 1;
  const hallD = HALL_WALL.south - HALL_WALL.north + 1;
  const hallCenterX = (HALL_WALL.west + HALL_WALL.east) / 2;
  const hallCenterZ = (HALL_WALL.north + HALL_WALL.south) / 2;

  const parts = useMemo(() => {
    const p: Part[] = [];
    const add = (x: number, y: number, z: number, w: number, h: number, d: number, color: string) =>
      p.push({ x, y, z, w, h, d, color });

    // Paredes do HALL e abertura do portão leste alinhado à Expedição.
    const wallH = 2.8;
    add(hallCenterX, wallH / 2, HALL_WALL.north, hallW, wallH, 0.28, STEEL);
    add(hallCenterX, wallH / 2, HALL_WALL.south, hallW, wallH, 0.28, STEEL);
    add(HALL_WALL.west, wallH / 2, hallCenterZ, 0.28, wallH, hallD, STEEL);

    const eastNorthEnd = HALL_GATE.z0 - 0.5;
    const eastNorthLen = eastNorthEnd - HALL_WALL.north;
    add(
      HALL_WALL.east,
      wallH / 2,
      HALL_WALL.north + eastNorthLen / 2,
      0.28,
      wallH,
      eastNorthLen,
      STEEL,
    );
    const eastSouthStart = HALL_GATE.z1 + 0.5;
    const eastSouthLen = HALL_WALL.south - eastSouthStart;
    add(
      HALL_WALL.east,
      wallH / 2,
      eastSouthStart + eastSouthLen / 2,
      0.28,
      wallH,
      eastSouthLen,
      STEEL,
    );
    const gateSpan = HALL_GATE.z1 - HALL_GATE.z0 + 1;
    add(HALL_WALL.east, 2.6, HALL_GATE.zCenter, 0.38, 0.55, gateSpan + 0.4, ORANGE);
    add(HALL_WALL.east, 1.4, eastNorthEnd, 0.42, 2.8, 0.42, ORANGE);
    add(HALL_WALL.east, 1.4, eastSouthStart, 0.42, 2.8, 0.42, ORANGE);

    // Colunas de apoio internas e pilastras ao longo das paredes do HALL.
    for (const col of WAREHOUSE_COLUMNS) {
      add(col.x, 1.8, col.z, 0.68, 3.6, 0.68, STEEL);
      add(col.x, 0.22, col.z, 0.74, 0.44, 0.74, ZONE_COLORS.expedicao);
    }
    for (let x = HALL.x0; x <= HALL.x1; x += 10) {
      add(x, 1.75, HALL_WALL.north + 0.1, 0.4, 3.5, 0.4, "#4b5b63");
      add(x, 1.75, HALL_WALL.south - 0.1, 0.4, 3.5, 0.4, "#4b5b63");
    }
    for (let z = HALL.z0; z <= HALL.z1; z += 10) {
      add(HALL_WALL.west + 0.1, 1.75, z, 0.4, 3.5, 0.4, "#4b5b63");
      if (z < HALL_GATE.z0 - 1 || z > HALL_GATE.z1 + 1)
        add(HALL_WALL.east - 0.1, 1.75, z, 0.4, 3.5, 0.4, "#4b5b63");
    }

    // Faixas de sinalização no contorno de cada zona.
    for (const zone of ZONE_LIST) {
      const color = ZONE_COLORS[zone.id];
      const cx = (zone.x0 + zone.x1) / 2;
      const cz = (zone.z0 + zone.z1) / 2;
      const w = zone.x1 - zone.x0 + 1;
      const d = zone.z1 - zone.z0 + 1;
      add(cx, 0.018, zone.z0 - 0.45, w, 0.025, 0.16, color);
      add(cx, 0.018, zone.z1 + 0.45, w, 0.025, 0.16, color);
      add(zone.x0 - 0.45, 0.018, cz, 0.16, 0.025, d, color);
      add(zone.x1 + 0.45, 0.018, cz, 0.16, 0.025, d, color);
    }

    // Marcações das posições de piso dos 3 blocos LIFO (2 colunas × 3 profundidades por produto).
    for (const block of BLOCK_GROUPS) {
      for (const x of block.cols) {
        for (const z of block.depths) {
          add(x, 0.02, z - 0.52, 1.05, 0.02, 0.08, block.color);
          add(x, 0.02, z + 0.52, 1.05, 0.02, 0.08, block.color);
          add(x - 0.5, 0.02, z, 0.08, 0.02, 1.05, block.color);
          add(x + 0.5, 0.02, z, 0.08, 0.02, 1.05, block.color);
        }
      }
    }

    // Estantes porta-paletes e faixas coloridas por corredor (amarelo, azul, verde).
    for (const c of RACK_CORRIDORS) {
      add(
        (ZONES.portaPaletes.x0 + ZONES.portaPaletes.x1) / 2,
        0.018,
        (c.corridorZ0 + c.corridorZ1) / 2,
        ZONES.portaPaletes.x1 - ZONES.portaPaletes.x0 - 1,
        0.02,
        0.22,
        c.color,
      );
    }
    for (const rack of RACK_TILES) {
      for (const px of [-0.45, 0.45])
        for (const pz of [-0.44, 0.44]) add(rack.x + px, 1.05, rack.z + pz, 0.07, 2.1, 0.07, STEEL);
      for (const y of [0.22, 1.08, 1.92]) add(rack.x, y, rack.z, 1, 0.09, 1, rack.color);
      add(rack.x, 0.09, rack.z, 0.92, 0.12, 0.92, "#6c4b32");
    }

    // Baías de expedição por destino (Casa Azul / Casa Laranja) e trilha até o portão leste.
    for (const lane of [EXPEDITION_LANES.azul, EXPEDITION_LANES.laranja]) {
      const c = DELIVERY_COLORS[lane.color];
      add(lane.x, 0.02, lane.z - 1.35, 3.2, 0.025, 0.14, c);
      add(lane.x, 0.02, lane.z + 1.35, 3.2, 0.025, 0.14, c);
      add(lane.x - 1.55, 0.02, lane.z, 0.14, 0.025, 2.8, c);
      add(lane.x + 1.55, 0.02, lane.z, 0.14, 0.025, 2.8, c);
    }
    for (let x = ZONES.expedicao.x1 + 0.5; x <= DISPATCH.x + 1.5; x += 1.2)
      add(x, 0.02, HALL_GATE.zCenter, 0.65, 0.025, 0.1, ZONE_COLORS.expedicao);

    return p;
  }, [hallCenterX, hallCenterZ, hallD, hallW]);

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[hallCenterX, -0.02, hallCenterZ]} receiveShadow>
        <planeGeometry args={[hallW, hallD]} />
        <meshStandardMaterial map={floor} color="#9aa7a8" roughnessMap={grain} roughness={0.95} />
      </mesh>
      <WarehouseWorld splitActive={splitActive} />
      <Instances parts={parts} />
      {ZONE_LIST.map((zone) => {
        const center = zoneCenter(zone);
        const w = zone.x1 - zone.x0 + 1;
        const d = zone.z1 - zone.z0 + 1;
        const color = ZONE_COLORS[zone.id];
        return (
          <group key={zone.id}>
            <mesh rotation-x={-Math.PI / 2} position={[center.x, 0.012, center.z]}>
              <planeGeometry args={[w, d]} />
              <meshStandardMaterial color={color} transparent opacity={0.14} />
            </mesh>
            <AreaSign
              text={zone.name.toUpperCase()}
              color={color}
              position={[center.x, 3.3, center.z]}
              width={4.6}
            />
          </group>
        );
      })}
      {BLOCK_GROUPS.map((block) => (
        <AreaSign
          key={block.product}
          text={`BLOCO ${block.letter} · ${PRODUCT_LABEL[block.product].toUpperCase()}`}
          color={block.color}
          position={[(block.cols[0] + block.cols[1]) / 2, 2.15, block.depths[2] - 0.5]}
          width={3.1}
        />
      ))}
      {RACK_CORRIDORS.map((corridor) => (
        <AreaSign
          key={corridor.product}
          text={`${corridor.colorName.toUpperCase()} · ${PRODUCT_LABEL[corridor.product].toUpperCase()}`}
          color={corridor.color}
          position={[ZONES.portaPaletes.x0 + 2.5, 2.35, corridor.corridorZ0 + 0.6]}
          width={3.3}
        />
      ))}
      {[EXPEDITION_LANES.azul, EXPEDITION_LANES.laranja].map((lane) => (
        <group key={lane.color}>
          <mesh rotation-x={-Math.PI / 2} position={[lane.x, 0.015, lane.z]}>
            <planeGeometry args={[3.1, 2.6]} />
            <meshStandardMaterial color={DELIVERY_COLORS[lane.color]} transparent opacity={0.34} />
          </mesh>
          <AreaSign
            text={`EXPEDIÇÃO · ${lane.label.toUpperCase()}`}
            color={DELIVERY_COLORS[lane.color]}
            position={[lane.x, 2.1, lane.z]}
            width={3.2}
          />
        </group>
      ))}
    </group>
  );
}

function TargetHighlight() {
  const guideRoot = useRef<THREE.Group>(null);
  const guideMat = useRef<THREE.MeshBasicMaterial>(null);
  const bayRoot = useRef<THREE.Group>(null);
  const bayMat = useRef<THREE.MeshBasicMaterial>(null);
  const palletRing = useRef<THREE.Group>(null);

  const applyForViewer = useCallback((viewerIdx: number, elapsed: number) => {
    const g = runtime.game;
    const gr = guideRoot.current;
    const br = bayRoot.current;
    const pr = palletRing.current;
    if (!g || !gr || !br || !pr) return;
    if (g.level.mode !== "warehouse") {
      gr.visible = false;
      br.visible = false;
      pr.visible = false;
      return;
    }
    const ui = useUI.getState();
    let idx = viewerIdx;
    if (!runtime.splitActive && ui.onlineRole === null) {
      if (g.logistics.forklift.driver >= 0) {
        idx = g.logistics.forklift.driver;
      } else {
        const jackOwner = g.logistics.jacks.find((j) => j.owner >= 0)?.owner;
        idx = jackOwner !== undefined && jackOwner >= 0 ? jackOwner : 0;
      }
    }
    const target = targetAlignmentInfo(g, idx);
    if (!target) {
      gr.visible = false;
      br.visible = false;
      pr.visible = false;
      return;
    }
    const pulse = g.extra.reduced ? 1 : 1 + Math.sin(elapsed * 6) * 0.08;
    const highlightColor = target.valid ? "#3ecf8e" : "#ef4444";

    gr.visible = true;
    gr.position.set(target.x, 0.045, target.z);
    gr.scale.set(pulse, 1, pulse);
    if (guideMat.current) {
      guideMat.current.color.set(highlightColor);
      guideMat.current.opacity = target.valid ? (target.aligned ? 0.95 : 0.72) : 0.9;
    }

    br.visible = true;
    br.position.set(target.slotX, target.slotY, target.slotZ);
    if (bayMat.current) {
      bayMat.current.color.set(highlightColor);
      bayMat.current.opacity = target.valid ? (target.aligned ? 0.52 : 0.24) : 0.48;
    }

    pr.visible = target.valid && target.aligned;
    if (pr.visible) {
      pr.position.set(target.cargoX, 0.048, target.cargoZ);
      pr.scale.set(pulse, 1, pulse);
    }
  }, []);

  useEffect(() => {
    runtime.viewportHooks.add(applyForViewer);
    return () => {
      runtime.viewportHooks.delete(applyForViewer);
    };
  }, [applyForViewer]);

  useFrame((state) => {
    if (!runtime.splitActive) applyForViewer(useUI.getState().viewPlayer, state.clock.elapsedTime);
  });
  return (
    <group>
      <group ref={guideRoot} visible={false}>
        <mesh rotation-x={-Math.PI / 2}>
          <ringGeometry args={[0.45, 0.65, 24]} />
          <meshBasicMaterial ref={guideMat} color="#3ecf8e" transparent opacity={0.72} />
        </mesh>
      </group>
      <group ref={bayRoot} visible={false}>
        <mesh rotation-x={-Math.PI / 2}>
          <planeGeometry args={[1.08, 0.98]} />
          <meshBasicMaterial ref={bayMat} color="#3ecf8e" transparent opacity={0.24} />
        </mesh>
      </group>
      <group ref={palletRing} visible={false}>
        <mesh rotation-x={-Math.PI / 2}>
          <ringGeometry args={[0.52, 0.72, 28]} />
          <meshBasicMaterial color="#3ecf8e" transparent opacity={0.95} />
        </mesh>
      </group>
    </group>
  );
}

function VehicleContextPrompt() {
  const sprite = useRef<THREE.Sprite>(null);
  const lastKey = useRef("");
  const badge = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 112;
    const ctx = canvas.getContext("2d");
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return { canvas, ctx, texture };
  }, []);

  useEffect(() => {
    return () => {
      badge.texture.dispose();
    };
  }, [badge]);

  const applyForViewer = useCallback(
    (viewerIdx: number) => {
      const g = runtime.game;
      const sp = sprite.current;
      if (!g || !sp) return;
      const ui = useUI.getState();
      if (g.level.mode !== "warehouse" || ui.screen !== "game" || ui.paused || ui.tutorial) {
        sp.visible = false;
        return;
      }
      let idx = viewerIdx;
      if (!runtime.splitActive && ui.onlineRole === null) {
        if (g.logistics.forklift.driver >= 0) {
          idx = g.logistics.forklift.driver;
        } else {
          const jackOwner = g.logistics.jacks.find((j) => j.owner >= 0)?.owner;
          idx = jackOwner !== undefined && jackOwner >= 0 ? jackOwner : 0;
        }
      }
      const prompt = warehouseVehiclePrompt(g, idx, ui.onlineRole !== null);
      const w = g.logistics.workers[idx];
      if (!prompt || !w) {
        sp.visible = false;
        return;
      }
      if (w.vehicle === "empilhadeira") {
        const f = g.logistics.forklift;
        sp.position.set(f.x + Math.sin(f.heading) * 1.35, 1.55, f.z + Math.cos(f.heading) * 1.35);
      } else if (w.jack >= 0) {
        const j = g.logistics.jacks[w.jack];
        if (!j) {
          sp.visible = false;
          return;
        }
        sp.position.set(j.x + Math.sin(j.heading) * 0.4, 1.15, j.z + Math.cos(j.heading) * 0.4);
      } else {
        sp.visible = false;
        return;
      }

      const nextKey = `${prompt.tone}:${prompt.text}`;
      if (lastKey.current !== nextKey && badge.ctx) {
        lastKey.current = nextKey;
        const { ctx, canvas, texture } = badge;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const bg =
          prompt.tone === "warn"
            ? "rgba(38, 16, 20, 0.92)"
            : prompt.tone === "ready"
              ? "rgba(14, 34, 28, 0.92)"
              : "rgba(22, 28, 34, 0.9)";
        const border =
          prompt.tone === "warn" ? "#ef4444" : prompt.tone === "ready" ? "#3ecf8e" : "#f2c230";
        const fg =
          prompt.tone === "warn" ? "#fecaca" : prompt.tone === "ready" ? "#a7f3d0" : "#f8fafc";

        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.roundRect(10, 10, canvas.width - 20, canvas.height - 20, 20);
        ctx.fill();
        ctx.strokeStyle = border;
        ctx.lineWidth = 6;
        ctx.stroke();

        ctx.fillStyle = fg;
        ctx.font =
          prompt.text.length > 34
            ? '800 30px "Inter", system-ui, sans-serif'
            : '800 34px "Inter", system-ui, sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(prompt.text, canvas.width / 2, canvas.height / 2 + 2, canvas.width - 52);
        texture.needsUpdate = true;
      }
      sp.visible = true;
    },
    [badge],
  );

  useEffect(() => {
    runtime.viewportHooks.add(applyForViewer);
    return () => {
      runtime.viewportHooks.delete(applyForViewer);
    };
  }, [applyForViewer]);

  useFrame(() => {
    if (!runtime.splitActive) applyForViewer(useUI.getState().viewPlayer);
  });

  return (
    <sprite ref={sprite} visible={false} scale={[2.15, 0.38, 1]} renderOrder={10}>
      <spriteMaterial map={badge.texture} transparent depthWrite={false} depthTest={false} />
    </sprite>
  );
}

function ModalVehicle({ modal, x, z }: { modal: TransportModal; x: number; z: number }) {
  if (modal === "rodoviario")
    return (
      <group position={[x + 1.3, 0, z]}>
        <BoxPart position={[0, 0.65, 0]} size={[1.7, 1, 1]} color="#e8e3d7" />
        <BoxPart position={[0, 0.45, 0.85]} size={[1.1, 0.75, 0.8]} color={MODAL_COLORS[modal]} />
      </group>
    );
  if (modal === "ferroviario")
    return (
      <group position={[x + 1.2, 0, z]}>
        <BoxPart position={[0, 0.7, 0]} size={[1.3, 1.1, 2.5]} color={MODAL_COLORS[modal]} />
        {[-0.65, 0.65].map((px) => (
          <BoxPart key={px} position={[px, 0.03, 0]} size={[0.08, 0.06, 4]} color="#20272b" />
        ))}
      </group>
    );
  if (modal === "aeroviario")
    return (
      <group position={[x + 1.1, 0.8, z]}>
        <mesh rotation-x={Math.PI / 2}>
          <capsuleGeometry args={[0.35, 1.8, 4, 12]} />
          <meshStandardMaterial color="#e8f0ef" roughness={0.35} />
        </mesh>
        <BoxPart position={[0, 0, 0]} size={[2.8, 0.08, 0.65]} color={MODAL_COLORS[modal]} />
      </group>
    );
  return (
    <group position={[x, 0.15, z + 1]}>
      <mesh rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.55, 0.8, 2.6, 4]} />
        <meshStandardMaterial color={MODAL_COLORS[modal]} roughness={0.55} />
      </mesh>
      <BoxPart position={[0, 0.75, 0]} size={[1, 0.65, 1]} color="#e8e3d7" />
    </group>
  );
}

function DistributionShell({ game }: { game: Game }) {
  const floor = useMemo(() => concreteTexture(), []);
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[11.5, -0.02, 7.5]} receiveShadow>
        <planeGeometry args={[24, 16]} />
        <meshStandardMaterial map={floor} color="#93a0a4" roughness={0.95} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[12, -0.04, 8]}>
        <planeGeometry args={[70, 60]} />
        <meshStandardMaterial color="#30383b" roughness={1} />
      </mesh>
      <BoxPart position={[11.5, 0.65, 0]} size={[24, 1.3, 0.25]} />
      <BoxPart position={[11.5, 0.18, 15]} size={[24, 0.36, 0.25]} />
      <BoxPart position={[0, 0.65, 7.5]} size={[0.25, 1.3, 15]} />
      <mesh rotation-x={-Math.PI / 2} position={[2.8, 0.015, 6]}>
        <planeGeometry args={[3.6, 9]} />
        <meshStandardMaterial color="#879da4" />
      </mesh>
      {Array.from({ length: 10 }, (_, i) => (
        <BoxPart
          key={i}
          position={[2.8, 0.12, 2.2 + i * 0.82]}
          size={[2.4, 0.12, 0.08]}
          color="#263035"
        />
      ))}
      <AreaSign text="CHEGADA · ETIQUETAS" color="#effbff" position={[3, 2.5, 1.8]} width={3.5} />
      {game.logistics.zones.map((zone) => (
        <group key={zone.modal}>
          <mesh rotation-x={-Math.PI / 2} position={[zone.x, 0.02, zone.z]}>
            <planeGeometry args={[3.6, 3.1]} />
            <meshStandardMaterial color={MODAL_COLORS[zone.modal]} transparent opacity={0.38} />
          </mesh>
          <AreaSign
            text={`${zone.modal === "rodoviario" ? "🚚" : zone.modal === "ferroviario" ? "🚆" : zone.modal === "aeroviario" ? "✈" : "⚓"} ${MODAL_LABEL[zone.modal].toUpperCase()}`}
            color={MODAL_COLORS[zone.modal]}
            position={[zone.x, 2.7, zone.z]}
            width={3.2}
          />
          {zone.modal !== "rodoviario" && <ModalVehicle modal={zone.modal} x={zone.x} z={zone.z} />}
        </group>
      ))}
    </group>
  );
}

function CargoView({
  cargo,
  index,
  splitActive,
}: {
  cargo: LogisticsCargo;
  index: number;
  splitActive: boolean;
}) {
  const root = useRef<THREE.Group>(null);
  const tag = useRef<THREE.Group>(null);
  const text = useRef<HTMLSpanElement>(null);
  const stripMat = useRef<THREE.MeshStandardMaterial>(null);
  const backStripMat = useRef<THREE.MeshStandardMaterial>(null);
  const destMat = useRef<THREE.MeshStandardMaterial>(null);
  const backDestMat = useRef<THREE.MeshStandardMaterial>(null);
  const lastText = useRef("");
  const lastDisplay = useRef<string | null>(null);
  const show = useUI((s) => s.screen === "game" && !s.paused && !s.tutorial) && !splitActive;
  const initialColor = cargo.product ? PRODUCT_COLORS[cargo.product] : MODAL_COLORS[cargo.modal];
  useFrame(() => {
    const g = runtime.game;
    const c = g?.logistics.cargo[index];
    const o = root.current;
    if (!g || !c || !o) return;
    o.visible = c.status !== "expedido" || g.logistics.stage === "armazenagem";
    o.position.set(c.x, c.y, c.z);
    const warehouse = g.level.mode === "warehouse";
    const mainColor = warehouse ? PRODUCT_COLORS[c.product] : MODAL_COLORS[c.modal];
    if (stripMat.current) stripMat.current.color.set(mainColor);
    if (backStripMat.current) backStripMat.current.color.set(mainColor);
    if (destMat.current) destMat.current.color.set(DELIVERY_COLORS[c.destColor]);
    if (backDestMat.current) backDestMat.current.color.set(DELIVERY_COLORS[c.destColor]);
    let near = false;
    if (c.status !== "distribuido") {
      for (const p of g.players) {
        const d = Math.hypot(p.pos.x - c.x, p.pos.z - c.z);
        if (d < 4) {
          near = true;
          break;
        }
      }
    }
    if (tag.current) tag.current.visible = near;
    if (text.current) {
      const nextDisplay = near && !c.holder ? "" : "none";
      if (lastDisplay.current !== nextDisplay) {
        lastDisplay.current = nextDisplay;
        text.current.style.display = nextDisplay;
      }
      if (nextDisplay === "") {
        const nextText = warehouse
          ? `${PRODUCT_LABEL[c.product]} (${PRODUCT_COLOR_NAME[c.product]}) · ${c.storedOnce ? `EXPEDIR ${c.destColor.toUpperCase()}` : `Casa ${c.destColor}`}`
          : `${c.size === "palete" ? "PALETE" : "CAIXA"} · ${MODAL_LABEL[c.modal]}`;
        if (lastText.current !== nextText) {
          lastText.current = nextText;
          text.current.textContent = nextText;
          text.current.style.color = mainColor;
          text.current.style.borderColor = mainColor;
        }
      }
    }
  });
  return (
    <group ref={root}>
      {cargo.size === "palete" && (
        <>
          <BoxPart position={[0, -0.11, 0]} size={[0.9, 0.14, 0.8]} color={WOOD} />
          {[-0.3, 0, 0.3].map((x) => (
            <BoxPart key={x} position={[x, -0.2, 0]} size={[0.14, 0.12, 0.75]} color="#6c4b32" />
          ))}
        </>
      )}
      <BoxPart
        position={[0, cargo.size === "palete" ? 0.25 : 0, 0]}
        size={cargo.size === "palete" ? [0.76, 0.62, 0.66] : [0.55, 0.5, 0.55]}
        color={BOX}
      />
      <mesh position={[0, cargo.size === "palete" ? 0.25 : 0, 0.34]}>
        <boxGeometry args={[0.38, 0.22, 0.015]} />
        <meshStandardMaterial ref={stripMat} color={initialColor} roughness={0.65} />
      </mesh>
      <mesh position={[0, cargo.size === "palete" ? 0.25 : 0, -0.34]}>
        <boxGeometry args={[0.38, 0.22, 0.015]} />
        <meshStandardMaterial ref={backStripMat} color={initialColor} roughness={0.65} />
      </mesh>
      {cargo.size === "palete" && (
        <>
          <mesh position={[0, 0.48, 0.34]}>
            <boxGeometry args={[0.24, 0.1, 0.018]} />
            <meshStandardMaterial
              ref={destMat}
              color={DELIVERY_COLORS[cargo.destColor]}
              roughness={0.6}
            />
          </mesh>
          <mesh position={[0, 0.48, -0.34]}>
            <boxGeometry args={[0.24, 0.1, 0.018]} />
            <meshStandardMaterial
              ref={backDestMat}
              color={DELIVERY_COLORS[cargo.destColor]}
              roughness={0.6}
            />
          </mesh>
        </>
      )}
      <group ref={tag}>
        {show && (
          <Html
            position={[0, 1.15, 0]}
            center
            zIndexRange={[5, 0]}
            style={{ pointerEvents: "none" }}
          >
            <span
              ref={text}
              className="whitespace-nowrap rounded border bg-background/85 px-1.5 py-0.5 text-[10px] font-bold"
              style={{ borderColor: initialColor, color: initialColor }}
            />
          </Html>
        )}
      </group>
    </group>
  );
}

function JackView({ jack, index }: { jack: PalletJack; index: number }) {
  const root = useRef<THREE.Group>(null);
  const handle = useRef<THREE.Group>(null);
  const color = jack.product ? PRODUCT_COLORS[jack.product] : ORANGE;

  const applyForViewer = useCallback(
    (viewerIdx: number) => {
      const g = runtime.game;
      const j = g?.logistics.jacks[index];
      if (!g || !root.current || !j) return;
      const ui = useUI.getState();
      const viewId = runtime.splitActive || ui.onlineRole !== null ? viewerIdx : 0;
      const viewPlayer = g.players[viewId];
      const viewWorker = g.logistics.workers[viewId];
      const isLocalFp =
        g.level.mode === "warehouse" &&
        j.owner === viewId &&
        Boolean(viewPlayer) &&
        !viewPlayer?.cleaning &&
        !viewWorker?.vehicle;
      if (isLocalFp && viewPlayer) {
        const yaw =
          ui.onlineRole === "guest" && viewId === 1 ? getGuestLook().yaw : (viewWorker?.yaw ?? 0);
        const fx = Math.sin(yaw);
        const fz = -Math.cos(yaw);
        root.current.position.set(viewPlayer.pos.x + fx * 1.08, 0, viewPlayer.pos.z + fz * 1.08);
        root.current.rotation.y = Math.atan2(fx, fz);
        if (handle.current) handle.current.rotation.x = -0.36;
      } else {
        root.current.position.set(j.x, 0, j.z);
        root.current.rotation.y = j.heading;
        if (handle.current) handle.current.rotation.x = 0;
      }
    },
    [index],
  );

  useEffect(() => {
    runtime.viewportHooks.add(applyForViewer);
    return () => {
      runtime.viewportHooks.delete(applyForViewer);
    };
  }, [applyForViewer]);

  useFrame(() => {
    if (!runtime.splitActive) applyForViewer(useUI.getState().viewPlayer);
  });
  return (
    <group ref={root}>
      {[-0.25, 0.25].map((x) => (
        <BoxPart key={x} position={[x, 0.12, 0.45]} size={[0.13, 0.09, 1.25]} color={color} />
      ))}
      <BoxPart position={[0, 0.28, -0.15]} size={[0.65, 0.35, 0.35]} color={color} />
      <group ref={handle} position={[0, 0.28, -0.35]}>
        <BoxPart position={[0, 0.57, 0]} size={[0.07, 1.25, 0.07]} color={STEEL} />
        <BoxPart position={[0, 1.15, 0]} size={[0.55, 0.08, 0.08]} color="#20272b" />
      </group>
      {[-0.3, 0.3].map((x) => (
        <mesh key={x} position={[x, 0.18, -0.25]} rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[0.13, 0.13, 0.09, 10]} />
          <meshStandardMaterial color="#171b1d" />
        </mesh>
      ))}
    </group>
  );
}

function DeliveryTruck() {
  const fitted = useFitted(MODELS.truck, { footprint: 2.8 });
  const object = useMemo(() => fitted.object.clone(true), [fitted]);
  const root = useRef<THREE.Group>(null);
  useFrame(() => {
    const t = runtime.game?.logistics.truck;
    if (!root.current || !t) return;
    root.current.position.set(t.x, 0, t.z);
    root.current.rotation.y = t.heading;
  });
  return (
    <group ref={root} position={[TRUCK_SPAWN.x, 0, TRUCK_SPAWN.z]}>
      <primitive object={object} />
      <pointLight position={[0, 0.8, 1.8]} color="#fff2bf" intensity={2} distance={8} />
    </group>
  );
}

function DeliveryRoute() {
  const root = useRef<THREE.Group>(null);
  const laneCenterX = (TRUCK_LANE.minX + TRUCK_LANE.maxX) / 2;
  const laneLen = WORLD_HEIGHT - TRUCK_LANE.minZ;
  const laneCenterZ = TRUCK_LANE.minZ + laneLen / 2;
  useFrame(() => {
    const stage = runtime.game?.logistics.stage;
    if (root.current) root.current.visible = stage === "entrega" || stage === "concluida";
  });
  return (
    <group ref={root} visible={false}>
      <mesh rotation-x={-Math.PI / 2} position={[laneCenterX, 0.01, laneCenterZ]} receiveShadow>
        <planeGeometry args={[TRUCK_LANE.maxX - TRUCK_LANE.minX + 1.2, laneLen]} />
        <meshStandardMaterial color="#3b4245" roughness={1} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[laneCenterX, 0.04, WORLD_HEIGHT - 2]}>
        <planeGeometry args={[5.2, 3]} />
        <meshStandardMaterial color="#3ecf8e" emissive="#3ecf8e" emissiveIntensity={0.4} />
      </mesh>
      <AreaSign
        text="DESTINO · ENTREGA"
        color="#3ecf8e"
        position={[laneCenterX, 3.5, WORLD_HEIGHT - 2]}
        width={4}
      />
    </group>
  );
}

void DeliveryRoute;
export function LogisticsScene({ game }: { game: Game }) {
  const cargoKeys = useUI((s) => s.itemKeys);
  const players = useUI((s) => s.players);
  const onlineRole = useUI((s) => s.onlineRole);
  const splitPref = useUI((s) => s.splitScreen);
  const splitActive = isSplitScreenActive(game.level.mode, players, onlineRole, splitPref);
  const jack0 = game.logistics.jacks[0];
  return (
    <group>
      <ambientLight intensity={0.35} />
      {game.level.mode === "warehouse" ? (
        <WarehouseShell splitActive={splitActive} />
      ) : (
        <DistributionShell game={game} />
      )}
      {game.level.mode === "warehouse" && <TargetHighlight />}
      {game.level.mode === "warehouse" && <VehicleContextPrompt />}

      {cargoKeys.map((key) => {
        const index = game.logistics.cargo.findIndex((c) => String(c.id) === key);
        const cargo = game.logistics.cargo[index];
        return cargo ? (
          <CargoView key={key} cargo={cargo} index={index} splitActive={splitActive} />
        ) : null;
      })}
      {game.logistics.jacks.map((jack, i) => (
        <JackView key={i} jack={jack} index={i} />
      ))}
      {game.level.mode === "warehouse" && <DeliveryTruck />}
      <AreaSign
        text={game.logistics.stage === "entrega" ? "ROTA EXTERNA" : "PALETEIRAS · E"}
        color="#e8871a"
        position={
          game.logistics.stage === "entrega"
            ? [TRUCK_SPAWN.x, 2, TRUCK_SPAWN.z]
            : [jack0?.x ?? 5, 1.9, jack0?.z ?? 13]
        }
        width={2.6}
      />
    </group>
  );
}
