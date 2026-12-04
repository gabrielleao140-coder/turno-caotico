import { describe, expect, it } from "vitest";
import { createGame, makeItem, step } from "./game";
import { LEVEL_1 } from "./level1";
import { LEVEL_2 } from "./level2";
import { LEVEL_3 } from "./level3";
import {
  boardCargo,
  configureRun,
  evolutionSummary,
  infraction,
  protectStation,
} from "./evolution";
import { normalizeNames, purchase, defaultProgress } from "../progress";
import { contractTarget, getMissions } from "../missions";
import { stepCleaning } from "./cleaning";
import { configureWarehouseStock, nearestTargetPosition, stepLogistics } from "./logistics";
import { configureFleet, warehouseWorker, stepWarehouseRun } from "./warehouse";
import { EMPTY_INPUT } from "./types";
import {
  AGV_CONTROL,
  AGV_ROUTES,
  DISPATCH,
  EXPEDITION_LANES,
  HALL,
  HALL_WALL,
  HOUSES,
  TRUCK_LANE,
  TRUCK_SPAWN,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  YARD,
  ZONE_LIST,
  ZONES,
  outdoorTruckPosition,
  warehouseGrid,
} from "./warehouseWorld";

describe("Turno Caótico", () => {
  it("limita a quatro jogadores locais", () =>
    expect(createGame(LEVEL_1, 5).players).toHaveLength(4));
  it("nomes têm 12 caracteres, trim, padrões e sufixo de duplicação", () => {
    expect(normalizeNames([" ", ""])).toEqual(["Lumi", "Beni", "Lumi 2", "Beni 2"]);
    expect(normalizeNames([" Ana ", "Ana"])).toEqual(["Ana", "Ana (2)", "Lumi 2", "Beni 2"]);
    expect(normalizeNames(["abcdefghijklmnop", "Beni"])[0]).toBe("abcdefghijkl");
  });
  it("cada jogador tem três slots vazios até pegar EPIs", () =>
    expect(createGame(LEVEL_1, 1).extra.workers[0]?.equipment).toEqual({
      luvas: 0,
      mascara: 0,
      botas: 0,
    }));
  it("sem proteção conta infração sem bloquear movimento ou operação", () => {
    const g = createGame(LEVEL_1, 1);
    const t = g.tiles.find((t) => t.kind === "press");
    if (!t) throw Error("prensa");
    protectStation(g, 0, t);
    expect(g.extra.infractions).toBe(1);
    expect(g.players[0]?.stunT).toBe(0);
  });
  it("três infrações apagam a zona e quatro provocam apagão breve", () => {
    const g = createGame(LEVEL_1, 1);
    for (let i = 0; i < 3; i++) infraction(g, 0, 1, 3, "teste");
    expect(g.extra.zones.find((z) => z.x === 1 && z.z === 3)?.state).toBe("apagada");
    infraction(g, 0, 1, 3, "teste");
    expect(g.extra.blackout).toBe(6);
  });
  it("bateria reserva reduz duração de apagão", () => {
    const g = createGame(LEVEL_1, 1);
    g.extra.modules.bateria = 2;
    for (let i = 0; i < 4; i++) infraction(g, 0, 1, 3, "teste");
    expect(g.extra.blackout).toBe(4);
  });
  it("scanner abre janela de 8s e entrega só após transferência de 4s", () => {
    const g = createGame(LEVEL_1, 1);
    g.phase = "playing";
    const dock = g.tiles.find((t) => t.kind === "dock" && t.color === "azul");
    if (!dock) throw Error("doca");
    g.orders = [
      { id: 99, product: "lanterna", color: "azul", timeLeft: 80, total: 80, vip: false },
    ];
    expect(
      boardCargo(g, dock, makeItem(g, "caixa", { product: "lanterna", label: "azul" }), 0),
    ).toBe(true);
    expect(g.extra.docks[0]?.left).toBe(8);
    expect(g.stats.delivered).toBe(0);
    for (let i = 0; i < 81; i++) step(g, 0.05, []);
    expect(g.stats.delivered).toBe(1);
    expect(g.extra.coins).toBe(12);
    expect(g.extra.workers[0]?.delivered).toBe(1);
  });
  it("carga atrasada retorna e conta infração atribuída", () => {
    const g = createGame(LEVEL_1, 1);
    g.phase = "playing";
    const dock = g.tiles.find((t) => t.kind === "dock");
    if (!dock?.color) throw Error("doca");
    g.orders = [
      { id: 99, product: "lanterna", color: dock.color, timeLeft: 80, total: 80, vip: false },
    ];
    const item = makeItem(g, "caixa", { product: "lanterna", label: dock.color });
    boardCargo(g, dock, item, 0);
    const cargo = g.extra.docks[0]?.cargo[0];
    if (!cargo) throw Error("carga");
    cargo.remaining = 20;
    for (let i = 0; i < 161; i++) step(g, 0.05, []);
    expect(g.extra.missed).toBe(1);
    expect(dock.item?.id).toBe(item.id);
    expect(g.extra.workers[0]?.infractions).toBeGreaterThanOrEqual(1);
  });
  it("fases têm modalidades e multiplicadores crescentes", () => {
    expect([LEVEL_1, LEVEL_2, LEVEL_3].map((l) => l.mode)).toEqual([
      "production",
      "warehouse",
      "distribution",
    ]);
    expect([LEVEL_1, LEVEL_2, LEVEL_3].map((l) => l.logistics?.coinMultiplier)).toEqual([
      1, 1.25, 1.5,
    ]);
  });
  it("dois jogadores dobram a meta e cada turno tem três missões", () => {
    expect(contractTarget(1, 1)).toBe(4);
    expect(contractTarget(1, 2)).toBe(8);
    expect(
      getMissions(
        { delivered: 0, maxCombo: 0, infractions: 1, early: 0, lightsOff: 0, allLightsOn: true },
        1,
        1,
      ),
    ).toHaveLength(3);
  });
  it("compra só desconta saldo suficiente e preserva teto de três níveis", () => {
    const p = defaultProgress();
    expect(purchase(p, "luvas")).toEqual(p);
    p.coins = 100;
    expect(purchase(p, "luvas").coins).toBe(20);
    expect(purchase(p, "luvas").purchased.luvas).toBe(2);
  });
  it("equipamentos comprados são configurados sem equipar automaticamente", () => {
    const g = createGame(LEVEL_1, 1);
    configureRun(g, {
      names: ["Teste"],
      purchased: { luvas: 3, mascara: 2, botas: 1 },
      modules: { turbo: 1, bateria: 1, drone: 1 },
      reduced: true,
    });
    expect(g.extra.workers[0]?.name).toBe("Teste");
    expect(g.extra.workers[0]?.equipment.luvas).toBe(0);
    expect(g.extra.purchased.luvas).toBe(3);
  });
  it("limpeza demora 1,5 s e dá 5 coins ao concluir", () => {
    const g = createGame(LEVEL_1, 1);
    const p = g.players[0];
    if (!p) throw Error("jogador");
    g.oil.push({ x: p.pos.x, z: p.pos.z, t: 30 });
    stepCleaning(g, p, { ...EMPTY_INPUT, contextPressed: true }, 0.5);
    stepCleaning(g, p, EMPTY_INPUT, 0.5);
    expect(g.oil).toHaveLength(1);
    expect(g.extra.coins).toBe(0);
    stepCleaning(g, p, EMPTY_INPUT, 0.5);
    expect(g.oil).toHaveLength(0);
    expect(g.extra.coins).toBe(5);
  });
  it("movimento cancela limpeza sem retirar óleo nem dar bônus", () => {
    const g = createGame(LEVEL_1, 1);
    const p = g.players[0];
    if (!p) throw Error("jogador");
    g.oil.push({ x: p.pos.x, z: p.pos.z, t: 30 });
    stepCleaning(g, p, { ...EMPTY_INPUT, interactPressed: true }, 0.5);
    stepCleaning(g, p, { ...EMPTY_INPUT, moveX: 1 }, 0.05);
    expect(p.cleaning).toBeNull();
    expect(g.oil).toHaveLength(1);
    expect(g.oil[0]?.cleanProgress).toBe(0);
    expect(g.extra.coins).toBe(0);
  });
  it("cada poça admite um único jogador limpando", () => {
    const g = createGame(LEVEL_1, 2);
    const a = g.players[0];
    const b = g.players[1];
    if (!a || !b) throw Error("jogadores");
    b.pos = { ...a.pos };
    g.oil.push({ x: a.pos.x, z: a.pos.z, t: 30 });
    stepCleaning(g, a, { ...EMPTY_INPUT, contextPressed: true }, 0.1);
    expect(stepCleaning(g, b, { ...EMPTY_INPUT, contextPressed: true }, 0.1)).toBe(false);
    expect(g.oil[0]?.cleaner).toBe(0);
  });
  it("caminhão não entra no almoxarifado nem nas casas", () => {
    expect(outdoorTruckPosition(ZONES.bloco.x0, ZONES.bloco.z0)).toBe(false);
    expect(outdoorTruckPosition(HOUSES[0].x, HOUSES[0].z)).toBe(false);
    expect(outdoorTruckPosition(TRUCK_SPAWN.x, TRUCK_SPAWN.z)).toBe(true);
    expect(outdoorTruckPosition(YARD.x0 + 5, TRUCK_SPAWN.z + 10)).toBe(true);
  });
  it("primeiro a entrar dirige, segundo vira carona e assume quando motorista sai", () => {
    const g = createGame(LEVEL_2, 2);
    const a = g.players[0];
    const b = g.players[1];
    if (!a || !b) throw Error("jogadores");
    a.pos = { x: TRUCK_SPAWN.x, z: TRUCK_SPAWN.z + 1 };
    b.pos = { x: TRUCK_SPAWN.x, z: TRUCK_SPAWN.z + 1.5 };
    warehouseWorker(g, a, { ...EMPTY_INPUT, truckPressed: true }, 0.05);
    warehouseWorker(g, b, { ...EMPTY_INPUT, truckPressed: true }, 0.05);
    expect(g.logistics.truck.driver).toBe(0);
    expect(g.logistics.delivery.passenger).toBe(1);
    warehouseWorker(g, a, { ...EMPTY_INPUT, truckPressed: true }, 0.05);
    expect(g.logistics.truck.driver).toBe(1);
    expect(g.logistics.delivery.passenger).toBe(-1);
  });
  it("caçamba aceita seis caixas e bloqueia a sétima", () => {
    const g = createGame(LEVEL_2, 1);
    const p = g.players[0];
    if (!p) throw Error("jogador");
    p.pos = { x: TRUCK_SPAWN.x, z: TRUCK_SPAWN.z + 1.4 };
    const d = g.logistics.delivery;
    for (let i = 0; i < 7; i++) {
      const o = d.orders[i];
      if (!o) throw Error("caixa");
      o.status = "held";
      o.owner = 0;
      d.held[0] = i;
      warehouseWorker(g, p, { ...EMPTY_INPUT, contextPressed: true }, 0.05);
    }
    expect(d.truckCargo).toHaveLength(6);
    expect(d.held[0]).toBe(6);
  });
  it("entrega na casa correta dá exatamente 50 TurnoCoins", () => {
    const g = createGame(LEVEL_2, 1);
    const p = g.players[0];
    const o = g.logistics.delivery.orders[0];
    if (!p || !o) throw Error("caixa");
    p.pos = { x: HOUSES[0].doorX, z: HOUSES[0].doorZ };
    o.status = "held";
    o.color = "azul";
    o.deadline = 90;
    g.logistics.delivery.held[0] = 0;
    warehouseWorker(g, p, { ...EMPTY_INPUT, contextPressed: true }, 0.05);
    expect(g.extra.coins).toBe(50);
    expect(g.stats.delivered).toBe(1);
    expect(g.extra.workers[0]?.earnedCoins).toBe(50);
  });
  it("cor errada bloqueia entrega e respeita cooldown de três segundos", () => {
    const g = createGame(LEVEL_2, 1);
    const p = g.players[0];
    const o = g.logistics.delivery.orders[0];
    if (!p || !o) throw Error("caixa");
    p.pos = { x: HOUSES[0].doorX, z: HOUSES[0].doorZ };
    o.status = "held";
    o.color = "laranja";
    g.logistics.delivery.held[0] = 0;
    warehouseWorker(g, p, { ...EMPTY_INPUT, contextPressed: true }, 0.05);
    g.time = 2.9;
    warehouseWorker(g, p, { ...EMPTY_INPUT, contextPressed: true }, 0.05);
    expect(g.extra.infractions).toBe(1);
    expect(o.status).toBe("held");
    expect(g.extra.coins).toBe(0);
    g.time = 3;
    warehouseWorker(g, p, { ...EMPTY_INPUT, contextPressed: true }, 0.05);
    expect(g.extra.infractions).toBe(2);
  });
  it("AGV ausente no nível 0, não desbloqueia na partida e atua no nível configurado pela Oficina", () => {
    const g = createGame(LEVEL_2, 1);
    g.stats.delivered = 3;
    stepWarehouseRun(g, 0.05);
    expect(g.logistics.delivery.agvLevel).toBe(0);
    const p = g.players[0];
    const c = g.logistics.cargo[0];
    if (!p || !c) throw Error("jogador");
    p.pos = { x: AGV_CONTROL.x, z: AGV_CONTROL.z };
    g.extra.coins = 500;
    warehouseWorker(g, p, { ...EMPTY_INPUT, contextPressed: true }, 0.05);
    expect(g.logistics.delivery.agvLevel).toBe(0);
    expect(g.extra.coins).toBe(500);
    const start0 = AGV_ROUTES[0][0];
    p.pos = { x: start0.x, z: start0.z };
    c.x = start0.x;
    c.z = start0.z;
    warehouseWorker(g, p, { ...EMPTY_INPUT, contextPressed: true }, 0.05);
    expect(c.holder).toBeNull();
    configureRun(g, {
      names: ["Lumi"],
      purchased: { luvas: 0, mascara: 0, botas: 0 },
      modules: { turbo: 0, bateria: 0, drone: 0 },
      reduced: false,
      agv: 1,
    });
    expect(g.logistics.delivery.agvLevel).toBe(1);
    warehouseWorker(g, p, { ...EMPTY_INPUT, contextPressed: true }, 0.05);
    expect(c.holder?.type).toBe("agv");
    p.pos = { x: AGV_CONTROL.x, z: AGV_CONTROL.z };
    warehouseWorker(g, p, { ...EMPTY_INPUT, contextPressed: true }, 0.05);
    expect(g.logistics.delivery.agvLevel).toBe(1);
    expect(g.extra.coins).toBe(500);
    const g1 = createGame(LEVEL_1, 1);
    const g3 = createGame(LEVEL_3, 1);
    configureFleet(g1, 2);
    configureFleet(g3, 2);
    expect(g1.logistics.delivery.agvLevel).toBe(0);
    expect(g3.logistics.delivery.agvLevel).toBe(0);
  });
  it("AGV para diante de personagem sem empurrar e retoma após desobstrução", () => {
    const g = createGame(LEVEL_2, 1);
    const a = g.logistics.delivery.agvs[0];
    const p = g.players[0];
    if (!a || !p) throw Error("AGV");
    const start0 = AGV_ROUTES[0][0];
    g.logistics.delivery.agvLevel = 1;
    a.waypoint = 1;
    p.pos = { x: start0.x + 0.7, z: start0.z };
    stepWarehouseRun(g, 0.05);
    expect(a.x).toBe(start0.x);
    expect(a.stopped).toBe(true);
    expect(p.pos.x).toBe(start0.x + 0.7);
    p.pos = { x: ZONES.expedicao.x0, z: ZONES.expedicao.z0 };
    stepWarehouseRun(g, 0.05);
    expect(a.x).toBeGreaterThan(start0.x);
    expect(a.stopped).toBe(false);
  });
  it("fase 3 usa seis entregas por jogador e metas recalibradas sem empilhadeira", () => {
    expect(contractTarget(3, 1)).toBe(6);
    expect(contractTarget(3, 4)).toBe(24);
    expect(LEVEL_3.stars).toEqual([168, 420, 735]);
    const g = createGame(LEVEL_3, 1);
    g.phase = "playing";
    const p = g.players[0];
    if (!p) throw Error("jogador");
    p.pos = { x: g.logistics.forklift.x, z: g.logistics.forklift.z };
    step(g, 0.05, [{ ...EMPTY_INPUT, interactPressed: true }]);
    expect(g.logistics.workers[0]?.vehicle).toBeNull();
    expect(g.logistics.forklift.driver).toBe(-1);
  });
  it("olhar para a direita aumenta yaw e olhar para baixo reduz pitch para qualquer jogador", () => {
    const g = createGame(LEVEL_2, 4);
    g.phase = "playing";
    step(g, 0.05, [
      { ...EMPTY_INPUT, lookX: 100, lookY: 100 },
      { ...EMPTY_INPUT, lookX: -40, lookY: 50 },
      { ...EMPTY_INPUT, lookX: 80, lookY: 0 },
      { ...EMPTY_INPUT, lookX: 0, lookY: -50 },
    ]);
    expect(g.logistics.workers[0]?.yaw).toBeCloseTo(0.25);
    expect(g.logistics.workers[0]?.pitch).toBeCloseTo(-0.2);
    expect(g.logistics.workers[1]?.yaw).toBeCloseTo(-0.1);
    expect(g.logistics.workers[1]?.pitch).toBeCloseTo(-0.1);
    expect(g.logistics.workers[2]?.yaw).toBeCloseTo(0.2);
    expect(g.logistics.workers[3]?.pitch).toBeCloseTo(0.1);
  });
  it("AGV leva a carga, descarrega e dá 4 coins sem permitir repetir recompensa na mesma rota", () => {
    const g = createGame(LEVEL_2, 1);
    const p = g.players[0];
    const c = g.logistics.cargo[0];
    if (!p || !c) throw Error("carga");
    const d = g.logistics.delivery;
    const start0 = AGV_ROUTES[0][0];
    d.agvLevel = 1;
    p.pos = { x: start0.x, z: start0.z };
    c.x = start0.x;
    c.z = start0.z;
    warehouseWorker(g, p, { ...EMPTY_INPUT, contextPressed: true }, 0.05);
    expect(c.holder?.type).toBe("agv");
    p.pos = { x: ZONES.expedicao.x0, z: ZONES.expedicao.z0 };
    for (let i = 0; i < 160; i++) stepWarehouseRun(g, 0.05);
    expect(c.holder).toBeNull();
    expect(c.agvCounted).toBe(1);
    expect(g.extra.coins).toBe(4);
    expect(g.stats.delivered).toBe(1);
    p.pos = { x: start0.x, z: start0.z };
    c.x = start0.x;
    c.z = start0.z;
    warehouseWorker(g, p, { ...EMPTY_INPUT, contextPressed: true }, 0.05);
    p.pos = { x: ZONES.expedicao.x0, z: ZONES.expedicao.z0 };
    for (let i = 0; i < 160; i++) stepWarehouseRun(g, 0.05);
    expect(g.extra.coins).toBe(4);
    expect(g.stats.delivered).toBe(1);
  });
  it("todo ponto de ZONES está dentro de HALL e nenhuma zona se sobrepõe", () => {
    expect(WORLD_WIDTH).toBe(72);
    expect(WORLD_HEIGHT).toBe(48);
    expect(LEVEL_2.grid).toHaveLength(WORLD_HEIGHT);
    expect(LEVEL_2.grid[0]).toHaveLength(WORLD_WIDTH);
    for (const z of ZONE_LIST) {
      for (let x = z.x0; x <= z.x1; x++) {
        for (let zz = z.z0; zz <= z.z1; zz++) {
          expect(x).toBeGreaterThanOrEqual(HALL.x0);
          expect(x).toBeLessThanOrEqual(HALL.x1);
          expect(zz).toBeGreaterThanOrEqual(HALL.z0);
          expect(zz).toBeLessThanOrEqual(HALL.z1);
        }
      }
    }
    for (let i = 0; i < ZONE_LIST.length; i++) {
      for (let j = i + 1; j < ZONE_LIST.length; j++) {
        const a = ZONE_LIST[i]!;
        const b = ZONE_LIST[j]!;
        const separated = a.x1 < b.x0 || b.x1 < a.x0 || a.z1 < b.z0 || b.z1 < a.z0;
        expect(separated).toBe(true);
      }
    }
  });
  it("caminhos livres na grade entre recebimento, bloco, porta-paletes, expedição e pátio leste", () => {
    const grid = warehouseGrid();
    const bfs = (sx: number, sz: number) => {
      const seen = new Set<string>([`${sx},${sz}`]);
      const queue: [number, number][] = [[sx, sz]];
      while (queue.length) {
        const [x, z] = queue.shift()!;
        for (const [dx, dz] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const nx = x + dx;
          const nz = z + dz;
          const key = `${nx},${nz}`;
          if (seen.has(key)) continue;
          if (grid[nz]?.[nx] !== ".") continue;
          seen.add(key);
          queue.push([nx, nz]);
        }
      }
      return seen;
    };
    const start = { x: ZONES.recebimento.x0 + 1, z: ZONES.recebimento.z0 + 1 };
    const reachable = bfs(start.x, start.z);
    for (const target of [
      { x: ZONES.bloco.x0 + 1, z: ZONES.bloco.z0 + 1 },
      { x: ZONES.portaPaletes.x0 + 1, z: ZONES.portaPaletes.z0 + 1 },
      { x: ZONES.expedicao.x0 + 1, z: ZONES.expedicao.z0 + 1 },
      { x: DISPATCH.x, z: DISPATCH.z },
    ]) {
      expect(reachable.has(`${target.x},${target.z}`)).toBe(true);
    }
    expect(DISPATCH.x).toBeGreaterThan(HALL_WALL.east);
    expect(TRUCK_SPAWN.x).toBeGreaterThan(HALL_WALL.east);
    expect(TRUCK_LANE.minX).toBeGreaterThan(HALL_WALL.east);
    for (const h of HOUSES) {
      expect(h.x - h.w / 2).toBeGreaterThan(HALL_WALL.east);
      expect(h.doorX).toBeGreaterThan(HALL_WALL.east);
    }
  });
  it("fase 2 inicia válida com 1 a 4 jogadores nos pontos de partida", () => {
    for (const count of [1, 2, 3, 4]) {
      const g = createGame(LEVEL_2, count);
      expect(g.players).toHaveLength(count);
      const keys = new Set<string>();
      for (const p of g.players) {
        expect(p.pos.x).toBeGreaterThanOrEqual(HALL.x0);
        expect(p.pos.x).toBeLessThanOrEqual(HALL.x1);
        expect(p.pos.z).toBeGreaterThanOrEqual(HALL.z0);
        expect(p.pos.z).toBeLessThanOrEqual(HALL.z1);
        const t = g.tiles[Math.round(p.pos.z) * g.w + Math.round(p.pos.x)];
        expect(t?.kind).toBe("floor");
        keys.add(`${p.pos.x},${p.pos.z}`);
      }
      expect(keys.size).toBe(count);
      step(g, 0.05, []);
    }
  });

  it("configureWarehouseStock distribui por produto e garante mínimo de 8 paletes", () => {
    const g = createGame(LEVEL_2, 1);
    configureWarehouseStock(g, { lanterna: 1, radio: 0, controle: 0 });
    expect(g.logistics.cargo).toHaveLength(8);
    expect(
      g.logistics.cargo.every((c) => c.destColor === "azul" || c.destColor === "laranja"),
    ).toBe(true);

    configureWarehouseStock(g, { lanterna: 4, radio: 3, controle: 2 });
    expect(g.logistics.cargo).toHaveLength(9);
    expect(g.logistics.cargo.filter((c) => c.product === "lanterna")).toHaveLength(4);
    expect(g.logistics.cargo.filter((c) => c.product === "radio")).toHaveLength(3);
    expect(g.logistics.cargo.filter((c) => c.product === "controle")).toHaveLength(2);
  });

  it("paleteira só pega o próprio produto e empilhadeira aceita qualquer produto", () => {
    const g = createGame(LEVEL_2, 1);
    g.phase = "playing";
    const s = g.logistics;
    const lanternaJackIdx = s.jacks.findIndex((j) => j.product === "lanterna");
    const jack = s.jacks[lanternaJackIdx];
    const p = g.players[0];
    if (lanternaJackIdx < 0 || !jack || !p) throw Error("paleteira");

    const radioCargo = s.cargo.find((c) => c.product === "radio");
    if (!radioCargo) throw Error("radio");
    radioCargo.x = 6;
    radioCargo.z = 20;
    s.workers[0]!.jack = lanternaJackIdx;
    jack.owner = 0;
    p.pos = { x: 5.0, z: 20 };
    stepLogistics(g, 0.05, [{ ...EMPTY_INPUT, yaw: Math.PI / 2, pitch: 0, pick: true }]);
    expect(jack.cargo).toBe(-1);
    expect(g.extra.notices.some((n) => n.text.includes("Esta paleteira é do produto"))).toBe(true);

    // Empilhadeira pega qualquer produto ao apertar pick alinhada e parada
    s.workers[0]!.jack = -1;
    jack.owner = -1;
    s.workers[0]!.vehicle = "empilhadeira";
    s.forklift.driver = 0;
    s.forklift.forkHeight = 0.2;
    s.forklift.x = 5;
    s.forklift.z = 20;
    s.forklift.heading = Math.PI / 2;
    stepLogistics(g, 0.05, [{ ...EMPTY_INPUT, yaw: 0, pitch: 0, pick: true }]);
    expect(s.forklift.cargo).toBe(radioCargo.id);
  });

  it("bloco aplica LIFO, bloqueia produto errado e exige garfo > 0,9 no nível 2", () => {
    const g = createGame(LEVEL_2, 1);
    g.phase = "playing";
    const s = g.logistics;
    const p = g.players[0]!;
    configureWarehouseStock(g, { lanterna: 5, radio: 3, controle: 2 });
    const lanterns = s.cargo.filter((c) => c.product === "lanterna");
    const radio = s.cargo.find((c) => c.product === "radio")!;
    const backSlot = s.slots.find(
      (q) =>
        q.kind === "bloco" &&
        q.product === "lanterna" &&
        q.col === 1 &&
        q.depth === 3 &&
        q.level === 0,
    )!;
    const midSlot = s.slots.find(
      (q) =>
        q.kind === "bloco" &&
        q.product === "lanterna" &&
        q.col === 1 &&
        q.depth === 2 &&
        q.level === 0,
    )!;
    const backTopSlot = s.slots.find(
      (q) =>
        q.kind === "bloco" &&
        q.product === "lanterna" &&
        q.col === 1 &&
        q.depth === 3 &&
        q.level === 1,
    )!;

    // Produto errado no Bloco A dá penalidade ao tentar guardar
    s.workers[0]!.vehicle = "empilhadeira";
    s.forklift.driver = 0;
    s.forklift.forkHeight = 0.2;
    s.forklift.cargo = radio.id;
    radio.holder = { type: "forklift", id: 0 };
    s.forklift.x = backSlot.x - 1;
    s.forklift.z = backSlot.z;
    s.forklift.heading = Math.PI / 2;
    stepLogistics(g, 0.05, [{ ...EMPTY_INPUT, yaw: 0, pitch: 0, pick: true }]);
    expect(g.extra.infractions).toBe(1);
    expect(backSlot.cargo).toBe(-1);

    // Guarda lanterna no fundo 3 (nível 1) com empilhadeira (garfo baixo) ao apertar pick
    s.forklift.cargo = lanterns[0]!.id;
    radio.holder = null;
    lanterns[0]!.holder = { type: "forklift", id: 0 };
    stepLogistics(g, 0.05, [{ ...EMPTY_INPUT, yaw: 0, pitch: 0, pick: true }]);
    expect(backSlot.cargo).toBe(lanterns[0]!.id);

    // Tentativa de colocar no nível 2 sem levantar garfo (> 0,9) bloqueia e emite aviso
    lanterns[1]!.holder = { type: "forklift", id: 0 };
    s.forklift.cargo = lanterns[1]!.id;
    s.forklift.forkHeight = 0.85;
    s.forklift.x = backTopSlot.x - 1;
    s.forklift.z = backTopSlot.z;
    // Simula ocupação do nível 1 no porta-paletes para isolar o nível 2
    const rackL2 = s.slots.find(
      (q) => q.kind === "portaPaletes" && q.product === "lanterna" && q.bay === 1 && q.level === 1,
    )!;
    const rackL1 = s.slots.find(
      (q) => q.kind === "portaPaletes" && q.product === "lanterna" && q.bay === 1 && q.level === 0,
    )!;
    rackL1.cargo = 999;
    s.forklift.x = rackL2.x;
    s.forklift.z = rackL2.z + 1.9;
    s.forklift.heading = Math.PI;
    stepLogistics(g, 0.05, [{ ...EMPTY_INPUT, yaw: 0, pitch: 0, pick: true }]);
    expect(rackL2.cargo).toBe(-1);

    // Com garfo > 0,9 armazena no nível 2 do porta-paletes
    s.forklift.forkHeight = 1.05;
    stepLogistics(g, 0.05, [{ ...EMPTY_INPUT, yaw: 0, pitch: 0, pick: true }]);
    expect(rackL2.cargo).toBe(lanterns[1]!.id);

    // LIFO no bloco: preenche fundo 2 (na frente do fundo 3) e tenta retirar o fundo 3 antes -> bloqueado
    s.forklift.forkHeight = 0.2;
    s.forklift.cargo = lanterns[2]!.id;
    lanterns[2]!.holder = { type: "forklift", id: 0 };
    s.forklift.x = midSlot.x - 1;
    s.forklift.z = midSlot.z;
    s.forklift.heading = Math.PI / 2;
    stepLogistics(g, 0.05, [{ ...EMPTY_INPUT, yaw: 0, pitch: 0, pick: true }]);
    expect(midSlot.cargo).toBe(lanterns[2]!.id);

    // Tenta retirar fundo 3 enquanto fundo 2 está na frente com paleteira de lanterna
    const lanternaJackIdx = s.jacks.findIndex((j) => j.product === "lanterna");
    const j = s.jacks[lanternaJackIdx]!;
    s.workers[0]!.vehicle = null;
    s.forklift.driver = -1;
    s.workers[0]!.jack = lanternaJackIdx;
    j.owner = 0;
    p.pos = { x: backSlot.x - 1.1, z: backSlot.z };
    stepLogistics(g, 0.05, [{ ...EMPTY_INPUT, yaw: Math.PI / 2, pitch: 0, pick: true }]);
    expect(j.cargo).toBe(-1);
    expect(g.extra.notices.some((n) => n.text.includes("LIFO"))).toBe(true);

    // Retira fundo 2 primeiro, depois consegue retirar fundo 3
    p.pos = { x: midSlot.x - 1.1, z: midSlot.z };
    stepLogistics(g, 0.05, [{ ...EMPTY_INPUT, yaw: Math.PI / 2, pitch: 0, pick: true }]);
    expect(j.cargo).toBe(lanterns[2]!.id);

    j.cargo = -1;
    lanterns[2]!.holder = null;
    p.pos = { x: backSlot.x - 1.1, z: backSlot.z };
    stepLogistics(g, 0.05, [{ ...EMPTY_INPUT, yaw: Math.PI / 2, pitch: 0, pick: true }]);
    expect(j.cargo).toBe(lanterns[0]!.id);
  });

  it("expedição exige armazenagem prévia e faixa da cor do destino", () => {
    const g = createGame(LEVEL_2, 1);
    g.phase = "playing";
    const s = g.logistics;
    const p = g.players[0]!;
    const c = s.cargo.find((item) => item.destColor === "azul")!;
    const jackIdx = s.jacks.findIndex((j) => j.product === c.product);
    const j = s.jacks[jackIdx]!;
    s.workers[0]!.jack = jackIdx;
    j.owner = 0;
    j.cargo = c.id;
    c.holder = { type: "jack", id: jackIdx };

    // Sem storedOnce não expede (e não solta no chão por estar na faixa)
    p.pos = { x: EXPEDITION_LANES.azul.x - 1.2, z: EXPEDITION_LANES.azul.z };
    stepLogistics(g, 0.05, [{ ...EMPTY_INPUT, yaw: Math.PI / 2, pitch: 0, pick: true }]);
    expect(s.expedited).toBe(0);
    expect(j.cargo).toBe(c.id);
    expect(g.extra.notices.some((n) => n.text.includes("Armazene o palete antes"))).toBe(true);

    // Após armazenagem, destino errado penaliza
    c.storedOnce = true;
    p.pos = { x: EXPEDITION_LANES.laranja.x - 1.2, z: EXPEDITION_LANES.laranja.z };
    stepLogistics(g, 0.05, [{ ...EMPTY_INPUT, yaw: Math.PI / 2, pitch: 0, pick: true }]);
    expect(g.extra.infractions).toBe(1);
    expect(s.expedited).toBe(0);

    // Na faixa da cor certa, indica o destino no nearestTargetPosition e expede ao apertar pick
    p.pos = { x: EXPEDITION_LANES.azul.x - 1.2, z: EXPEDITION_LANES.azul.z };
    stepLogistics(g, 0.05, [{ ...EMPTY_INPUT, yaw: Math.PI / 2, pitch: 0 }]);
    const target = nearestTargetPosition(g, 0);
    expect(target?.label).toContain("Casa Azul");
    stepLogistics(g, 0.05, [{ ...EMPTY_INPUT, yaw: Math.PI / 2, pitch: 0, pick: true }]);
    expect(s.expedited).toBe(1);
    expect(g.stats.delivered).toBe(1);
    expect(c.status).toBe("expedido");
  });

  it("partida simulada completa da fase 2 cumpre a meta do contrato pelas novas regras", () => {
    const g = createGame(LEVEL_2, 1);
    configureWarehouseStock(g, { lanterna: 3, radio: 3, controle: 2 });
    const s = g.logistics;
    const p = g.players[0]!;
    const dt = 1 / 30;
    const stepZero = () => step(g, dt, [{ ...EMPTY_INPUT, yaw: 0, pitch: 0 }]);
    for (let i = 0; i < 110; i++) stepZero();
    expect(g.phase).toBe("playing");

    const walkTo = (tx: number, tz: number, stopDist = 0.45, maxSteps = 600) => {
      for (let i = 0; i < maxSteps; i++) {
        const dx = tx - p.pos.x;
        const dz = tz - p.pos.z;
        const d = Math.hypot(dx, dz);
        if (d <= stopDist) break;
        step(g, dt, [
          {
            ...EMPTY_INPUT,
            yaw: 0,
            pitch: 0,
            moveX: dx / d,
            moveZ: dz / d,
          },
        ]);
      }
    };

    const pickFace = (tx: number, tz: number) => {
      const yaw = Math.atan2(tx - p.pos.x, -(tz - p.pos.z));
      for (let i = 0; i < 6 && Math.hypot(p.vel.x, p.vel.z) >= 0.9; i++) {
        step(g, dt, [{ ...EMPTY_INPUT, yaw, pitch: 0 }]);
      }
      step(g, dt, [{ ...EMPTY_INPUT, yaw, pitch: 0, pick: true }]);
    };

    const meta = contractTarget(2, 1);
    let safety = 0;
    while (g.stats.delivered < meta && safety++ < 12) {
      const pallet = s.cargo.find((c) => c.status === "recebimento" && !c.holder);
      if (!pallet) break;
      const jackIdx = s.jacks.findIndex((j) => j.product === pallet.product);
      const jack = s.jacks[jackIdx]!;

      // Solta paleteira anterior se for de outro produto, sem empilhar em cima de outra já estacionada
      const curJack = s.workers[0]!.jack;
      if (curJack >= 0 && curJack !== jackIdx) {
        if (
          s.jacks.some(
            (other, oi) => oi !== curJack && Math.hypot(p.pos.x - other.x, p.pos.z - other.z) < 2.2,
          )
        ) {
          walkTo(p.pos.x - 1.8, p.pos.z, 0.35);
        }
        step(g, dt, [{ ...EMPTY_INPUT, yaw: 0, pitch: 0, interactPressed: true }]);
      }
      if (s.workers[0]!.jack !== jackIdx) {
        walkTo(jack.x, jack.z, 0.35);
        step(g, dt, [{ ...EMPTY_INPUT, yaw: 0, pitch: 0, interactPressed: true }]);
      }
      expect(s.workers[0]!.jack).toBe(jackIdx);

      // Aproxima e aperta o botão de pegar apontado para o palete
      walkTo(pallet.x, pallet.z + 1.0, 0.35);
      pickFace(pallet.x, pallet.z);
      expect(jack.cargo).toBeGreaterThan(0);
      const picked = s.cargo.find((c) => c.id === jack.cargo)!;
      expect(picked.product).toBe(pallet.product);

      // Armazena no bloco (sempre livre no corredor sul até o bloco) apertando o botão
      const slot = s.slots.find(
        (q) =>
          q.kind === "bloco" &&
          q.product === picked.product &&
          q.level === 0 &&
          q.cargo < 0 &&
          !s.slots.some(
            (b) =>
              b.kind === "bloco" &&
              b.product === q.product &&
              b.col === q.col &&
              b.depth > q.depth &&
              b.level === 0 &&
              b.cargo < 0,
          ),
      )!;
      walkTo(slot.x, slot.z + 0.9, 0.45);
      pickFace(slot.x, slot.z);
      expect(picked.storedOnce).toBe(true);

      // Recua > 1,5 tile antes de voltar e retirar do bloco
      walkTo(slot.x, ZONES.bloco.z1 + 2.5, 0.5);
      walkTo(picked.x, picked.z + 1.0, 0.35);
      pickFace(picked.x, picked.z);
      expect(jack.cargo).toBe(picked.id);

      walkTo(p.pos.x, ZONES.bloco.z1 + 2.5, 0.6);
      const lane = EXPEDITION_LANES[picked.destColor];
      walkTo(lane.x - 1.2, lane.z, 0.6);
      pickFace(lane.x, lane.z);
      expect(picked.status).toBe("expedido");
    }

    expect(g.stats.delivered).toBeGreaterThanOrEqual(meta);
    expect(s.expedited).toBeGreaterThanOrEqual(meta);
    expect(evolutionSummary(g).completed).toBe(true);
    expect(g.score).toBeGreaterThanOrEqual(LEVEL_2.stars[0]);
  });
});
