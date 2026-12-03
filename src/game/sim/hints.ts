// In-game teaching: what the team and each player should do next.
// Pure TypeScript — no React, no three.js — so the rules are unit-testable.
import { cleaningHint } from "./cleaning";
import { T } from "./constants";
import { PRODUCT_LABEL, RECIPES, isComponent, isProduct } from "./items";
import type { ComponentKind, Player } from "./types";
import type { Game } from "./game";
import { logisticsHints } from "./logistics";

export interface Hint {
  /** null = a warning for the whole team; otherwise the player it talks to. */
  player: number | null;
  text: string;
  tone: "info" | "warn";
}

/** Shown while the countdown runs: how to read the board. */
export const START_TIP =
  "Cada pedido pede um produto numa cor de doca. Mãos vazias operam solda, montagem e embaladora.";

const COMPONENT_LABEL: Record<ComponentKind, string> = {
  carcaca: "carcaça",
  placa_soldada: "placa soldada",
  bateria: "bateria",
};

/**
 * The component that completes an assembly bench holding `have`.
 * A pending order decides which one the team actually wants.
 */
export function wantedComponent(g: Game, have: ComponentKind): ComponentKind | null {
  for (const o of g.orders) {
    const [a, b] = RECIPES[o.product];
    if (a === have) return b;
    if (b === have) return a;
  }
  for (const [a, b] of Object.values(RECIPES)) {
    if (a === have) return b;
    if (b === have) return a;
  }
  return null;
}

/** Team-wide hazards, most urgent first. Only one is shown at a time. */
function sharedHint(g: Game): Hint | null {
  if (g.tiles.some((t) => t.kind === "press" && t.state === "jammed"))
    return { player: null, text: "Prensa travada! Leve a sucata à lixeira", tone: "warn" };
  if (
    g.tiles.some(
      (t) => t.kind === "press" && t.item?.kind === "carcaca" && t.overtime >= T.PRESS_WARN,
    )
  )
    return { player: null, text: "Carcaça virando sucata — tire da prensa!", tone: "warn" };
  if (g.outage)
    return { player: null, text: "Sem energia: prensa, solda e esteira paradas", tone: "warn" };
  if (!g.door.open)
    return { player: null, text: "Porta automática fechada — espere abrir", tone: "info" };
  const runOver = g.players.some(
    (p) => Math.hypot(p.pos.x - g.forklift.x, p.pos.z - g.forklift.z) < 2.2,
  );
  if (runOver)
    return { player: null, text: "Empilhadeira chegando — saia da faixa amarela", tone: "warn" };
  if (g.oil.length)
    return { player: null, text: "Óleo no chão: o controle escorrega", tone: "info" };
  return null;
}

/** The next move for one player, based on what they carry. */
export function playerHint(g: Game, p: Player, localControls = false): string {
  const clean = cleaningHint(g, p, localControls);
  if (clean) return clean;
  const held = p.held;
  if (held) {
    switch (held.kind) {
      case "chapa":
        return "Leve a chapa à prensa";
      case "placa":
        return "Solde a placa na bancada de solda";
      case "bateria":
        return "Monte com a bateria na bancada";
      case "carcaca":
        return "Monte a carcaça na bancada";
      case "placa_soldada":
        return "Monte a placa soldada na bancada";
      case "sucata":
        return "Jogue a sucata na lixeira";
      case "caixa":
        return held.label ? `Despache na doca ${held.label}` : "Etiquete a caixa na cor do pedido";
      default:
        return isProduct(held.kind)
          ? `Produto pronto — embale (${PRODUCT_LABEL[held.kind]})`
          : "Leve o item à bancada";
    }
  }

  // Empty hands: point at whatever the line is waiting for.
  const bench = g.tiles.find(
    (t) => t.kind === "assembly" && !!t.item && !t.item2 && isComponent(t.item.kind),
  );
  if (bench?.item && isComponent(bench.item.kind)) {
    const need = wantedComponent(g, bench.item.kind);
    if (need) return `Montagem espera ${COMPONENT_LABEL[need]} — traga uma`;
  }
  const done = g.tiles.find(
    (t) => t.kind === "assembly" && !!t.item && !t.item2 && isProduct(t.item.kind),
  );
  if (done?.item && isProduct(done.item.kind))
    return `Pegue o ${PRODUCT_LABEL[done.item.kind]} pronto da montagem`;
  if (g.tiles.some((t) => t.kind === "weld" && t.item?.kind === "placa_soldada"))
    return "Pegue a placa soldada da bancada";
  if (g.tiles.some((t) => t.kind === "packer" && !!t.item && isProduct(t.item.kind)))
    return "Opere a embaladora (de mãos vazias)";
  if (g.tiles.some((t) => (t.kind === "conveyor" || t.kind === "spawner") && !!t.item))
    return "Pegue matéria-prima na esteira";
  for (const it of g.items.values()) if (it.onFloor) return "Pegue o item caído no chão";
  return "Espere a esteira trazer matéria-prima";
}

/** What the HUD shows this frame: at most one team warning, plus one step per player. */
export function nextHints(g: Game, focusPlayer?: number, localControls = false): Hint[] {
  if (g.level.mode && g.level.mode !== "production")
    return logisticsHints(g, focusPlayer, localControls);
  if (g.phase !== "playing") return [{ player: null, text: START_TIP, tone: "info" }];
  const out: Hint[] = [];
  const shared = sharedHint(g);
  if (shared) out.push(shared);
  for (const p of g.players) {
    if (focusPlayer !== undefined && p.id !== focusPlayer) continue;
    out.push({ player: p.id, text: playerHint(g, p, localControls), tone: "info" });
  }
  return out;
}
