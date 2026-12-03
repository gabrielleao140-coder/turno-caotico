import { infraction, notice } from "./evolution";
import type { Game } from "./game";
import type { LabelColor, Player, PlayerInput } from "./types";
import {
  AGV_CONTROL,
  AGV_ROUTES,
  DISPATCH,
  EXPEDITION_DROP,
  HOUSES,
  ZONES,
  interactionKey,
  outdoorTruckPosition,
  truckKey,
} from "./warehouseWorld";

export const TRUCK_CAPACITY = 6;
export const HOUSE_REWARD = 50;
export interface DeliveryOrder {
  id: number;
  color: LabelColor;
  x: number;
  y: number;
  z: number;
  status: "empty" | "counter" | "floor" | "held" | "truck";
  owner: number;
  issuedAt: number;
  deadline: number;
}
export interface AGV {
  x: number;
  z: number;
  heading: number;
  waypoint: number;
  waiting: number;
  stopped: boolean;
  cargo: number[];
  owner: number;
  completed: number;
}
export interface WarehouseRun {
  orders: DeliveryOrder[];
  held: number[];
  passenger: number;
  spawnIn: number;
  delivered: number;
  nextColor: LabelColor;
  lastWrong: number[];
  lastCollision: number[];
  truckCargo: number[];
  agvLevel: number;
  agvs: AGV[];
  agvSoundIn: number;
}
const near = (ax: number, az: number, bx: number, bz: number, r: number) =>
  Math.hypot(ax - bx, az - bz) <= r;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export function createWarehouseRun(g: Game): WarehouseRun {
  return {
    orders: Array.from({ length: 18 }, (_, id) => ({
      id,
      color: "azul",
      x: DISPATCH.x,
      y: 0.7,
      z: DISPATCH.z,
      status: "empty",
      owner: -1,
      issuedAt: 0,
      deadline: 0,
    })),
    held: g.players.map(() => -1),
    passenger: -1,
    spawnIn: 0,
    delivered: 0,
    nextColor: g.rng() < 0.5 ? "azul" : "laranja",
    lastWrong: g.players.map(() => -99),
    lastCollision: g.players.map(() => -99),
    truckCargo: [],
    agvLevel: 0,
    agvs: AGV_ROUTES.map((route) => ({
      x: route[0]?.x ?? 2,
      z: route[0]?.z ?? 6,
      heading: Math.PI / 2,
      waypoint: 0,
      waiting: 0,
      stopped: true,
      cargo: [],
      owner: 0,
      completed: 0,
    })),
    agvSoundIn: 0,
  };
}

/** O nível do AGV vem da Oficina e fica fixo durante o turno da fase 2. */
export function configureFleet(g: Game, level: number) {
  if (g.level.mode !== "warehouse") return;
  const clamped = Math.max(0, Math.min(3, Math.floor(Number.isFinite(level) ? level : 0)));
  g.logistics.delivery.agvLevel = clamped;
}
export function truckRear(g: Game) {
  const t = g.logistics.truck;
  return { x: t.x - Math.sin(t.heading) * 1.4, z: t.z - Math.cos(t.heading) * 1.4 };
}
function warnCollision(g: Game, player: number) {
  const d = g.logistics.delivery;
  if (g.time - (d.lastCollision[player] ?? -99) < 3) return;
  d.lastCollision[player] = g.time;
  infraction(g, player, g.logistics.truck.x, g.logistics.truck.z, "colisão com o caminhão", true);
  g.score = Math.max(0, g.score - 6);
}
function exitTruck(g: Game, p: Player): boolean {
  const s = g.logistics;
  const d = s.delivery;
  const t = s.truck;
  if (Math.abs(t.speed) > 0.6) {
    notice(g, "Pare o caminhão para desembarcar", t.x, t.z);
    return false;
  }
  for (const side of [1, -1]) {
    const x = t.x + Math.cos(t.heading) * side * 1.45;
    const z = t.z - Math.sin(t.heading) * side * 1.45;
    const tile = g.tiles[Math.round(z) * g.w + Math.round(x)];
    if (
      !tile ||
      tile.kind !== "floor" ||
      g.players.some(
        (q) => q.id !== p.id && !s.workers[q.id]?.vehicle && near(x, z, q.pos.x, q.pos.z, 0.6),
      )
    )
      continue;
    p.pos.x = x;
    p.pos.z = z;
    p.vel.x = 0;
    p.vel.z = 0;
    const w = s.workers[p.id];
    if (w) {
      w.vehicle = null;
      w.yaw = Math.PI - t.heading;
    }
    if (t.driver === p.id) {
      t.driver = d.passenger;
      d.passenger = -1;
    } else d.passenger = -1;
    return true;
  }
  notice(g, "Saída bloqueada — estacione com espaço ao lado", t.x, t.z);
  return false;
}
function driveTruck(g: Game, p: Player, input: PlayerInput, dt: number) {
  const t = g.logistics.truck;
  const throttle = clamp(-input.moveZ, -1, 1);
  t.speed = clamp(t.speed + throttle * 5.5 * dt, -3.6, 8.5);
  t.speed *= Math.exp(-(Math.abs(throttle) < 0.05 ? 2 : 0.18) * dt);
  // Forward = +Z; positive steering is screen right (toward -X at yaw zero).
  const heading =
    t.heading -
    clamp(input.moveX, -1, 1) * clamp(Math.abs(t.speed) / 3, 0, 1) * Math.sign(t.speed) * 1.15 * dt;
  const x = t.x + Math.sin(heading) * t.speed * dt;
  const z = t.z + Math.cos(heading) * t.speed * dt;
  let blocked = !outdoorTruckPosition(x, z);
  for (const q of g.players)
    if (!g.logistics.workers[q.id]?.vehicle && near(x, z, q.pos.x, q.pos.z, 1.65)) blocked = true;
  const f = g.logistics.forklift;
  if (near(x, z, f.x, f.z, 1.8)) blocked = true;
  for (const j of g.logistics.jacks) if (near(x, z, j.x, j.z, 1.7)) blocked = true;
  if (blocked) {
    if (Math.abs(t.speed) > 1) warnCollision(g, p.id);
    t.speed = 0;
  } else {
    t.x = x;
    t.z = z;
    t.heading = heading;
  }
  if (t.speed > 7.4 && g.time - (g.logistics.delivery.lastCollision[p.id] ?? -99) >= 3) {
    g.logistics.delivery.lastCollision[p.id] = g.time;
    infraction(g, p.id, t.x, t.z, "excesso de velocidade", true);
    g.score = Math.max(0, g.score - 6);
  }
}
function deliverOrder(g: Game, p: Player, order: DeliveryOrder): boolean {
  const house = HOUSES.find((h) => near(p.pos.x, p.pos.z, h.doorX, h.doorZ, 1.65));
  if (!house) return false;
  const d = g.logistics.delivery;
  if (house.color !== order.color) {
    if (g.time - (d.lastWrong[p.id] ?? -99) >= 3) {
      d.lastWrong[p.id] = g.time;
      infraction(
        g,
        p.id,
        p.pos.x,
        p.pos.z,
        `Etiqueta incorreta! Esta casa aceita apenas pedidos ${house.color === "azul" ? "Azul" : "Laranja"}`,
      );
      g.stats.wrong++;
      g.events.push({ type: "logistics", good: false });
    }
    return true;
  }
  order.status = "empty";
  order.owner = -1;
  d.held[p.id] = -1;
  d.delivered++;
  g.logistics.delivered = true;
  g.stats.delivered++;
  g.extra.shipped++;
  g.combo++;
  g.stats.maxCombo = Math.max(g.stats.maxCombo, g.combo);
  g.score += HOUSE_REWARD;
  g.extra.coins += HOUSE_REWARD;
  const w = g.extra.workers[p.id];
  if (w) {
    w.delivered++;
    w.earnedCoins = (w.earnedCoins ?? 0) + HOUSE_REWARD;
  }
  if (g.time <= order.deadline) {
    g.extra.early++;
    g.score += 5;
  }
  notice(g, `${w?.name ?? "Equipe"}: entrega ${order.color} · +50`, p.pos.x, p.pos.z, true);
  g.events.push({ type: "logistics", good: true });
  return true;
}
function loadAgv(g: Game, p: Player): boolean {
  const s = g.logistics;
  const d = s.delivery;
  for (let i = 0; i < (d.agvLevel >= 3 ? 2 : d.agvLevel > 0 ? 1 : 0); i++) {
    const a = d.agvs[i];
    if (!a || a.waypoint !== 0 || !a.stopped || !near(p.pos.x, p.pos.z, a.x, a.z, 1.6)) continue;
    const capacity = d.agvLevel >= 2 ? 2 : 1;
    if (a.cargo.length >= capacity) {
      notice(g, "AGV carregado — aguarde a próxima viagem", a.x, a.z);
      return true;
    }
    const w = s.workers[p.id];
    const jack = w && w.jack >= 0 ? s.jacks[w.jack] : undefined;
    const id = (w?.carrying ?? -1) >= 0 ? w?.carrying : jack?.cargo;
    const c =
      s.cargo.find((c) => c.id === id) ??
      s.cargo.find(
        (c) =>
          !c.holder &&
          (i === 0 ? !c.storedOnce : c.storedOnce) &&
          c.status !== "expedido" &&
          near(c.x, c.z, a.x, a.z, 1.8),
      );
    if (!c || (i === 0 && c.storedOnce) || (i === 1 && !c.storedOnce)) {
      notice(
        g,
        i === 0 ? "Traga uma carga do recebimento" : "Traga um palete já armazenado",
        a.x,
        a.z,
      );
      return true;
    }
    if (w && w.carrying === c.id) w.carrying = -1;
    if (jack && jack.cargo === c.id) jack.cargo = -1;
    if (c.slot >= 0) {
      const slot = s.slots[c.slot];
      if (slot) slot.cargo = -1;
      c.slot = -1;
    }
    c.holder = { type: "agv", id: i };
    c.status = "carregado";
    a.cargo.push(c.id);
    a.owner = p.id;
    a.waiting = capacity > 1 ? 1.8 : 0.4;
    g.events.push({ type: "place" });
    return true;
  }
  return false;
}
/** Context actions intercept only their objects; all existing controls remain available elsewhere. */
export function warehouseWorker(g: Game, p: Player, input: PlayerInput, dt: number): boolean {
  const s = g.logistics;
  const d = s.delivery;
  const w = s.workers[p.id];
  const t = s.truck;
  if (!w || w.vehicle === "empilhadeira") return false;
  if (w.vehicle === "caminhao") {
    if (t.driver === p.id) driveTruck(g, p, input, dt);
    p.vel.x = 0;
    p.vel.z = 0;
    p.moving = false;
    if (input.truckPressed) exitTruck(g, p);
    return true;
  }
  if (input.truckPressed && near(p.pos.x, p.pos.z, t.x, t.z, 2.3)) {
    if (Math.abs(t.speed) > 0.6 || (t.driver >= 0 && d.passenger >= 0)) {
      notice(g, "Caminhão em movimento ou sem assentos livres", t.x, t.z);
      return true;
    }
    if (d.held[p.id] !== -1 || w.carrying >= 0 || w.jack >= 0 || p.held) {
      notice(g, "Coloque a carga antes de entrar no caminhão", t.x, t.z);
      return true;
    }
    if (t.driver < 0) t.driver = p.id;
    else d.passenger = p.id;
    w.vehicle = "caminhao";
    p.vel.x = 0;
    p.vel.z = 0;
    return true;
  }
  if (!(input.interactPressed || input.contextPressed)) return false;
  if (loadAgv(g, p)) return true;
  const held = d.orders[d.held[p.id] ?? -1];
  const rear = truckRear(g);
  if (held) {
    if (deliverOrder(g, p, held)) return true;
    if (near(p.pos.x, p.pos.z, rear.x, rear.z, 1.6) && Math.abs(t.speed) < 0.6) {
      if (d.truckCargo.length >= TRUCK_CAPACITY) {
        notice(g, "Caçamba cheia: máximo de 6 caixas", rear.x, rear.z);
        return true;
      }
      d.truckCargo.push(held.id);
      held.status = "truck";
      held.owner = -1;
      d.held[p.id] = -1;
      g.events.push({ type: "place" });
      return true;
    }
    held.status = "floor";
    held.owner = -1;
    held.x = p.pos.x + p.facing.x * 0.7;
    held.z = p.pos.z + p.facing.z * 0.7;
    held.y = 0.3;
    d.held[p.id] = -1;
    g.events.push({ type: "drop" });
    return true;
  }
  if (p.held || w.carrying >= 0 || w.jack >= 0) return false;
  if (
    near(p.pos.x, p.pos.z, rear.x, rear.z, 1.6) &&
    Math.abs(t.speed) < 0.6 &&
    d.truckCargo.length > 0
  ) {
    const id = d.truckCargo.shift();
    const o = id === undefined ? undefined : d.orders[id];
    if (o) {
      o.status = "held";
      o.owner = p.id;
      d.held[p.id] = o.id;
      g.events.push({ type: "pickup" });
    }
    return true;
  }
  const box = d.orders.find(
    (o) =>
      (o.status === "counter" || o.status === "floor") && near(p.pos.x, p.pos.z, o.x, o.z, 1.45),
  );
  if (box) {
    box.status = "held";
    box.owner = p.id;
    d.held[p.id] = box.id;
    g.events.push({ type: "pickup" });
    return true;
  }
  return false;
}
function stepAgvs(g: Game, dt: number) {
  const s = g.logistics;
  const d = s.delivery;
  let moving = false;
  for (let i = 0; i < (d.agvLevel >= 3 ? 2 : d.agvLevel > 0 ? 1 : 0); i++) {
    const a = d.agvs[i];
    const route = AGV_ROUTES[i];
    if (!a || !route) continue;
    if (a.waypoint === 0) {
      a.stopped = true;
      if (!a.cargo.length) continue;
      a.waiting -= dt;
      if (a.waiting > 0) continue;
      a.waypoint = 1;
    }
    const target = route[a.waypoint];
    if (!target) continue;
    const dx = target.x - a.x;
    const dz = target.z - a.z;
    const distance = Math.hypot(dx, dz);
    const advance = Math.min(distance, dt * (d.agvLevel >= 2 ? 1.7 : 1.05));
    const x = a.x + (dx / Math.max(distance, 0.001)) * advance;
    const z = a.z + (dz / Math.max(distance, 0.001)) * advance;
    a.stopped =
      g.players.some((p) => !s.workers[p.id]?.vehicle && near(x, z, p.pos.x, p.pos.z, 1.05)) ||
      near(x, z, s.forklift.x, s.forklift.z, 1.15) ||
      s.jacks.some((j) => near(x, z, j.x, j.z, 0.95)) ||
      d.agvs.some(
        (other, j) => j !== i && j < (d.agvLevel >= 3 ? 2 : 1) && near(x, z, other.x, other.z, 0.9),
      );
    if (!a.stopped) {
      a.x = x;
      a.z = z;
      if (distance > 0.01) a.heading = Math.atan2(dx, dz);
      moving = true;
      if (distance <= advance + 0.001) {
        if (a.waypoint === 2) {
          let unloaded = 0;
          for (const id of a.cargo) {
            const c = s.cargo.find((c) => c.id === id);
            if (!c) continue;
            const drop = route[2];
            c.holder = null;
            c.x = (i === 0 ? (drop?.x ?? ZONES.bloco.x0 + 1) : EXPEDITION_DROP.x) + unloaded * 0.8;
            c.z = i === 0 ? (drop?.z ?? 9.8) - 1.2 : EXPEDITION_DROP.z + 1.2;
            c.y = 0.22;
            c.cooldown = 1;
            unloaded++;
            if (i === 0) {
              c.status = "recebimento";
            } else {
              c.status = "expedido";
              s.expedited++;
              g.extra.shipped++;
            }
            const routeBit = 1 << i;
            if (((c.agvCounted ?? 0) & routeBit) === 0) {
              c.agvCounted = (c.agvCounted ?? 0) | routeBit;
              g.stats.delivered++;
              g.extra.coins += 4;
              g.score += 10;
              const w = g.extra.workers[a.owner];
              if (w) w.delivered++;
              notice(g, "AGV: carga entregue · +4 coins", c.x, c.z, true);
              g.events.push({ type: "logistics", good: true });
            }
          }
          a.cargo.length = 0;
          a.completed++;
        }
        a.waypoint = (a.waypoint + 1) % route.length;
      }
    }
    for (let j = 0; j < a.cargo.length; j++) {
      const c = s.cargo.find((c) => c.id === a.cargo[j]);
      if (c) {
        c.x = a.x;
        c.z = a.z;
        c.y = 0.45 + j * 0.65;
      }
    }
  }
  d.agvSoundIn -= dt;
  if (moving && d.agvSoundIn <= 0) {
    d.agvSoundIn = 1.6;
    g.events.push({ type: "agv" });
  }
}
export function stepWarehouseRun(g: Game, dt: number) {
  const s = g.logistics;
  const d = s.delivery;
  const t = s.truck;
  if (t.driver < 0) t.speed *= Math.exp(-5 * dt);
  for (const p of g.players) {
    if (s.workers[p.id]?.vehicle === "caminhao") {
      const side = t.driver === p.id ? -0.35 : 0.35;
      p.pos.x = t.x + Math.cos(t.heading) * side + Math.sin(t.heading) * 0.55;
      p.pos.z = t.z - Math.sin(t.heading) * side + Math.cos(t.heading) * 0.55;
      p.facing.x = Math.sin(t.heading);
      p.facing.z = Math.cos(t.heading);
    }
    const o = d.orders[d.held[p.id] ?? -1];
    if (o) {
      o.x = p.pos.x + p.facing.x * 0.5;
      o.z = p.pos.z + p.facing.z * 0.5;
      o.y = 0.8;
    }
  }
  for (let i = 0; i < d.truckCargo.length; i++) {
    const o = d.orders[d.truckCargo[i] ?? -1];
    if (!o) continue;
    const lx = ((i % 2) - 0.5) * 0.55;
    const lz = -0.4 - Math.floor(i / 2) * 0.5;
    o.x = t.x + Math.cos(t.heading) * lx + Math.sin(t.heading) * lz;
    o.z = t.z - Math.sin(t.heading) * lx + Math.cos(t.heading) * lz;
    o.y = 0.9;
  }
  d.spawnIn -= dt;
  const pending = d.orders.filter((o) => o.status === "counter");
  if (d.spawnIn <= 0 && pending.length < 3) {
    const o = d.orders.find((o) => o.status === "empty");
    if (o) {
      o.color = d.nextColor;
      d.nextColor = g.rng() < 0.45 ? o.color : o.color === "azul" ? "laranja" : "azul";
      o.status = "counter";
      o.issuedAt = g.time;
      o.deadline = g.time + 90;
      const free =
        [DISPATCH.z - 1, DISPATCH.z, DISPATCH.z + 1].find(
          (z) => !pending.some((other) => Math.abs(other.z - z) < 0.4),
        ) ?? DISPATCH.z - 1;
      o.x = DISPATCH.x;
      o.z = free;
      o.y = 0.7;
      o.owner = -1;
      d.spawnIn = 9;
    }
  }
  stepAgvs(g, dt);
}
export function guideDestination(g: Game, player = 0) {
  const d = g.logistics.delivery;
  const held = d.orders[d.held[player] ?? -1];
  let oldest = held;
  if (!oldest && g.logistics.workers[player]?.vehicle === "caminhao") {
    for (const id of d.truckCargo) {
      const o = d.orders[id];
      if (o && (!oldest || o.issuedAt < oldest.issuedAt)) oldest = o;
    }
  }
  if (!oldest) return null;
  const p = g.players[player];
  if (!p) return null;
  let best: (typeof HOUSES)[number] = HOUSES[0];
  let distance = Infinity;
  for (const h of HOUSES)
    if (h.color === oldest.color) {
      const v = Math.hypot(h.doorX - p.pos.x, h.doorZ - p.pos.z);
      if (v < distance) {
        best = h;
        distance = v;
      }
    }
  return { x: best.doorX, z: best.doorZ, color: oldest.color, distance };
}
export function warehouseHint(g: Game, p: Player, localControls = false): string | null {
  const s = g.logistics;
  const d = s.delivery;
  const w = s.workers[p.id];
  const keyIdx = localControls ? 0 : p.id;
  const key = interactionKey(keyIdx);
  if (w?.vehicle === "caminhao")
    return s.truck.driver === p.id
      ? `W/S acelera/freia · A/D dirige · [${truckKey(keyIdx)}] Sair`
      : `Carona · [${truckKey(keyIdx)}] Sair quando parado`;
  if (d.orders[d.held[p.id] ?? -1]) return `[${key}] Colocar caixa / entregar na casa da mesma cor`;
  const rear = truckRear(g);
  if (near(p.pos.x, p.pos.z, rear.x, rear.z, 1.8))
    return `[${key}] Pegar/Colocar caixa · [${truckKey(keyIdx)}] Entrar no caminhão`;
  if (near(p.pos.x, p.pos.z, s.truck.x, s.truck.z, 2.5))
    return `[${truckKey(keyIdx)}] Entrar no caminhão · 2 assentos`;
  if (d.orders.some((o) => o.status === "counter" && near(p.pos.x, p.pos.z, o.x, o.z, 1.7)))
    return `[${key}] Pegar caixa de pedido`;
  for (let i = 0; i < (d.agvLevel >= 3 ? 2 : d.agvLevel > 0 ? 1 : 0); i++) {
    const a = d.agvs[i];
    if (a && a.waypoint === 0 && near(p.pos.x, p.pos.z, a.x, a.z, 1.8))
      return `[${key}] Carregar AGV · depois libere a faixa`;
  }
  return null;
}
