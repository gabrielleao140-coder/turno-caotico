// Shared world geometry: the drawing and collision system use the same bounds.
import { PRODUCT_BLOCK_LETTER, PRODUCT_COLOR_NAME, PRODUCT_COLORS, PRODUCTS } from "./items";
import type { LabelColor, ProductKind } from "./types";

export const WORLD_WIDTH = 72;
export const WORLD_HEIGHT = 48;

export const HALL = { x0: 1, x1: 50, z0: 1, z1: 30 } as const;
export const HALL_WALL = {
  west: HALL.x0 - 1,
  east: HALL.x1 + 1,
  north: HALL.z0 - 1,
  south: HALL.z1 + 1,
} as const;
export const HALL_GATE = {
  x: HALL_WALL.east,
  z0: 21,
  z1: 25,
  zCenter: 23,
} as const;

export type ZoneId = "recebimento" | "bloco" | "portaPaletes" | "expedicao";
export interface ZoneRect {
  id: ZoneId;
  name: string;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** Fluxo oeste → leste dentro do HALL, separado por corredores livres para empilhadeira. */
export const ZONES: Record<ZoneId, ZoneRect> = {
  recebimento: { id: "recebimento", name: "Recebimento", x0: 2, x1: 9, z0: 2, z1: 29 },
  bloco: { id: "bloco", name: "Bloco", x0: 12, x1: 24, z0: 3, z1: 15 },
  portaPaletes: { id: "portaPaletes", name: "Porta-paletes", x0: 28, x1: 46, z0: 3, z1: 15 },
  expedicao: { id: "expedicao", name: "Expedição", x0: 28, x1: 48, z0: 18, z1: 29 },
};
export const ZONE_LIST: readonly ZoneRect[] = [
  ZONES.recebimento,
  ZONES.bloco,
  ZONES.portaPaletes,
  ZONES.expedicao,
];

export const zoneCenter = (zone: ZoneRect) => ({
  x: (zone.x0 + zone.x1) / 2,
  z: (zone.z0 + zone.z1) / 2,
});

export const WAREHOUSE_COLUMNS = [
  { x: ZONES.bloco.x0 + 6, z: ZONES.expedicao.z0 + 3 },
  { x: ZONES.bloco.x0 + 6, z: ZONES.expedicao.z1 - 2 },
] as const;

const RACK_XS = [
  ZONES.portaPaletes.x0 + 2, // 30
  ZONES.portaPaletes.x0 + 5, // 33
  ZONES.portaPaletes.x0 + 8, // 36
  ZONES.portaPaletes.x0 + 11, // 39
  ZONES.portaPaletes.x0 + 14, // 42
  ZONES.portaPaletes.x0 + 17, // 45
] as const;

export const RACK_CORRIDORS: readonly {
  product: ProductKind;
  rackZ: number;
  corridorZ0: number;
  corridorZ1: number;
  color: string;
  colorName: string;
}[] = PRODUCTS.map((product, i) => {
  const rackZ = ZONES.portaPaletes.z0 + i * 4; // 3, 7, 11 -> corridors 4..6, 8..10, 12..14 (3 tiles each)
  return {
    product,
    rackZ,
    corridorZ0: rackZ + 1,
    corridorZ1: rackZ + 3,
    color: PRODUCT_COLORS[product],
    colorName: PRODUCT_COLOR_NAME[product],
  };
});

export const RACK_TILES: readonly {
  x: number;
  z: number;
  product: ProductKind;
  color: string;
  bay: number;
}[] = RACK_CORRIDORS.flatMap((c) =>
  RACK_XS.map((x, bayIdx) => ({
    x,
    z: c.rackZ,
    product: c.product,
    color: c.color,
    bay: bayIdx + 1,
  })),
);

export const BLOCK_GROUPS: readonly {
  product: ProductKind;
  letter: "A" | "B" | "C";
  color: string;
  cols: readonly [number, number];
  depths: readonly [number, number, number]; // [depth 1 front, depth 2, depth 3 back]
}[] = PRODUCTS.map((product, i) => {
  const baseX = ZONES.bloco.x0 + 0.6 + i * 4.8; // A: 12.6/13.8, B: 17.4/18.6, C: 22.2/23.4
  return {
    product,
    letter: PRODUCT_BLOCK_LETTER[product],
    color: PRODUCT_COLORS[product],
    cols: [baseX, baseX + 1.2] as const,
    depths: [ZONES.bloco.z0 + 4.4, ZONES.bloco.z0 + 3.0, ZONES.bloco.z0 + 1.6] as const, // front 7.4, mid 6.0, back 4.6
  };
});

export interface WarehouseSlotDef {
  x: number;
  z: number;
  kind: "bloco" | "portaPaletes";
  product: ProductKind;
  level: 0 | 1;
  col: number;
  depth: number;
  bay: number;
  label: string;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const WAREHOUSE_SLOT_DEFS: readonly WarehouseSlotDef[] = [
  ...BLOCK_GROUPS.flatMap((b) =>
    b.cols.flatMap((x, colIdx) =>
      b.depths.flatMap((z, depthIdx) =>
        ([0, 1] as const).map((level) => ({
          x,
          z,
          kind: "bloco" as const,
          product: b.product,
          level,
          col: colIdx + 1,
          depth: depthIdx + 1,
          bay: 0,
          label: `Bloco ${b.letter} · fundo ${depthIdx + 1} · nível ${level + 1}`,
        })),
      ),
    ),
  ),
  ...RACK_CORRIDORS.flatMap((c) =>
    RACK_XS.flatMap((x, bayIdx) =>
      ([0, 1] as const).map((level) => ({
        x,
        z: c.rackZ,
        kind: "portaPaletes" as const,
        product: c.product,
        level,
        col: 0,
        depth: 0,
        bay: bayIdx + 1,
        label: `Corredor ${cap(c.colorName)} · baia ${bayIdx + 1} · nível ${level + 1}`,
      })),
    ),
  ),
];

export const WAREHOUSE_SLOTS: readonly { x: number; z: number }[] = WAREHOUSE_SLOT_DEFS;

export const AGV_CONTROL = { x: HALL.x0, z: HALL.z1 } as const;
export const EXPEDITION_POINT = { x: ZONES.expedicao.x1, z: HALL_GATE.zCenter } as const;
export const EXPEDITION_LANES: Record<
  LabelColor,
  { color: LabelColor; x: number; z: number; label: string }
> = {
  azul: {
    color: "azul",
    x: ZONES.expedicao.x1 - 2,
    z: ZONES.expedicao.z0 + 2.5,
    label: "Casa Azul",
  },
  laranja: {
    color: "laranja",
    x: ZONES.expedicao.x1 - 2,
    z: ZONES.expedicao.z1 - 2.5,
    label: "Casa Laranja",
  },
};
export const EXPEDITION_DROP = { x: HALL_WALL.east + 1.5, z: HALL_GATE.zCenter } as const;

/** Área externa inteira a leste da parede do HALL. */
export const YARD = {
  x0: HALL_WALL.east + 1,
  x1: WORLD_WIDTH - 2,
  z0: HALL.z0,
  z1: WORLD_HEIGHT - 2,
} as const;
export const DISPATCH = { x: YARD.x0 + 2, z: HALL_GATE.zCenter } as const;
export const TRUCK_SPAWN = { x: YARD.x0 + 6, z: HALL_GATE.zCenter } as const;
export const TRUCK_LANE = {
  minX: YARD.x0 + 3.5,
  maxX: YARD.x0 + 9.5,
  minZ: YARD.z0 + 1,
} as const;

export const DELIVERY_COLORS: Record<LabelColor, string> = { azul: "#3B82F6", laranja: "#F97316" };
export const HOUSES = [
  {
    color: "azul" as const,
    x: WORLD_WIDTH - 6,
    z: HALL.z0 + 7,
    w: 5,
    d: 6,
    doorX: WORLD_WIDTH - 10.5,
    doorZ: HALL.z0 + 7,
  },
  {
    color: "laranja" as const,
    x: YARD.x0 + 5,
    z: WORLD_HEIGHT - 6,
    w: 6,
    d: 4,
    doorX: YARD.x0 + 5,
    doorZ: WORLD_HEIGHT - 9.5,
  },
  {
    color: "azul" as const,
    x: WORLD_WIDTH - 6,
    z: WORLD_HEIGHT - 6,
    w: 5,
    d: 4,
    doorX: WORLD_WIDTH - 6,
    doorZ: WORLD_HEIGHT - 9.5,
  },
] as const;

export const AGV_ROUTES = [
  [
    { x: ZONES.recebimento.x0 + 5, z: 9.8 },
    { x: ZONES.bloco.x0 + 1, z: 9.8 },
    { x: ZONES.bloco.x0 + 1, z: 10.2 },
    { x: ZONES.recebimento.x0 + 5, z: 10.2 },
  ],
  [
    { x: ZONES.expedicao.x1 - 4, z: HALL_GATE.zCenter - 0.2 },
    { x: HALL.x1, z: HALL_GATE.zCenter - 0.2 },
    { x: DISPATCH.x, z: HALL_GATE.zCenter + 0.2 },
    { x: HALL.x1, z: HALL_GATE.zCenter + 0.2 },
  ],
] as const;

export function warehouseGrid(): string[] {
  const rows = Array.from({ length: WORLD_HEIGHT }, () => Array<string>(WORLD_WIDTH).fill("."));
  const set = (x: number, z: number, ch: string) => {
    const r = rows[z];
    if (r) r[x] = ch;
  };
  for (let x = 0; x < WORLD_WIDTH; x++) {
    set(x, 0, "#");
    set(x, WORLD_HEIGHT - 1, "#");
  }
  for (let z = 0; z < WORLD_HEIGHT; z++) {
    set(0, z, "#");
    set(WORLD_WIDTH - 1, z, "#");
  }
  for (let x = HALL_WALL.west; x <= HALL_WALL.east; x++) set(x, HALL_WALL.south, "#");
  for (let z = HALL.z0; z <= HALL.z1; z++)
    if (z < HALL_GATE.z0 || z > HALL_GATE.z1) set(HALL_WALL.east, z, "#");
  for (const col of WAREHOUSE_COLUMNS) set(col.x, col.z, "#");
  for (const rack of RACK_TILES) set(rack.x, rack.z, "C");
  for (const house of HOUSES) {
    for (let z = Math.ceil(house.z - house.d / 2); z <= Math.floor(house.z + house.d / 2); z++)
      for (let x = Math.ceil(house.x - house.w / 2); x <= Math.floor(house.x + house.w / 2); x++)
        set(x, z, "#");
  }
  set(HALL.x0, HALL.z0, "Q");
  set(HALL.x1, HALL.z0, "R");
  set(AGV_CONTROL.x, AGV_CONTROL.z, "C");
  return rows.map((r) => r.join(""));
}

export function outdoorTruckPosition(x: number, z: number, radius = 1.5): boolean {
  if (
    x < radius + 0.5 ||
    z < radius + 0.5 ||
    x > WORLD_WIDTH - 1.5 - radius ||
    z > WORLD_HEIGHT - 1.5 - radius
  )
    return false;
  // O caminhão mantém todo o contorno fora do HALL (paredes em HALL_WALL).
  if (x < HALL_WALL.east + 0.5 + radius && z < HALL_WALL.south + 0.5 + radius) return false;
  for (const h of HOUSES)
    if (Math.abs(x - h.x) < h.w / 2 + radius && Math.abs(z - h.z) < h.d / 2 + radius) return false;
  return true;
}

export const interactionKey = (player: number) =>
  player === 0 ? "E" : player === 1 ? "ENTER" : "X";
export const truckKey = (player: number) =>
  player === 0 ? "F" : player === 1 ? "CTRL DIREITO" : "Y";
export const pickKey = (player: number) => (player === 0 ? "Espaço" : player === 1 ? "K" : "A");
