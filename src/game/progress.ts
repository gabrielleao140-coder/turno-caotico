import {
  EPI_SLOTS,
  type Equipment,
  type Modules,
  type ModuleKey,
  type EpiSlot,
  EPI_PRICES,
  MODULES,
} from "./epi";
import { AGV_PRICES, type FleetKey } from "./fleet";
import { PRODUCTS } from "./sim/items";
import type { ProductKind } from "./sim/types";
export const PROGRESS_KEY = "turno-caotico:progresso";
export type ProductStock = Record<ProductKind, number>;
export interface Progress {
  coins: number;
  purchased: Equipment;
  modules: Modules;
  agv: number;
  unlocked: number;
  names: string[];
  reduced: boolean;
  stockByProduct: ProductStock;
}
export function splitLegacyStock(totalRaw: number): ProductStock {
  const total = Math.max(0, Math.min(99, Math.floor(Number.isFinite(totalRaw) ? totalRaw : 0)));
  const base = Math.floor(total / PRODUCTS.length);
  let rem = total % PRODUCTS.length;
  const out: ProductStock = { lanterna: base, radio: base, controle: base };
  for (const p of PRODUCTS) {
    if (rem > 0) {
      out[p] += 1;
      rem--;
    }
  }
  return out;
}
export function defaultProgress(): Progress {
  return {
    coins: 0,
    purchased: { luvas: 1, mascara: 1, botas: 1 },
    modules: { turbo: 0, bateria: 0, drone: 0 },
    agv: 0,
    unlocked: 1,
    names: ["Lumi", "Beni", "Lumi 2", "Beni 2"],
    reduced: false,
    stockByProduct: { lanterna: 3, radio: 3, controle: 2 },
  };
}
export function normalizeNames(names: string[]) {
  const defaults = ["Lumi", "Beni", "Lumi 2", "Beni 2"];
  const used = new Set<string>();
  return defaults.map((fallback, index) => {
    const base = (names[index] ?? "").trim().slice(0, 12) || fallback;
    let name = base;
    let suffix = 2;
    while (used.has(name.toLocaleLowerCase())) name = `${base.slice(0, 8)} (${suffix++})`;
    used.add(name.toLocaleLowerCase());
    return name;
  });
}
export function readProgress(): Progress {
  const fallback = defaultProgress();
  try {
    const data = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? "null");
    if (!data || typeof data !== "object") return fallback;
    const level = (v: unknown, min = 0) =>
      typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(3, Math.floor(v))) : min;
    const count = (v: unknown) =>
      typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(99, Math.floor(v))) : 0;
    for (const slot of EPI_SLOTS) fallback.purchased[slot] = level(data.purchased?.[slot], 1);
    for (const key of Object.keys(MODULES) as ModuleKey[])
      fallback.modules[key] = level(data.modules?.[key]);
    fallback.agv = level(data.agv, 0);
    fallback.coins =
      typeof data.coins === "number" && Number.isFinite(data.coins)
        ? Math.max(0, Math.floor(data.coins))
        : 0;
    fallback.unlocked = level(data.unlocked, 1);
    fallback.reduced = data.reduced === true;
    if (data.stockByProduct && typeof data.stockByProduct === "object") {
      fallback.stockByProduct = {
        lanterna: count(data.stockByProduct.lanterna),
        radio: count(data.stockByProduct.radio),
        controle: count(data.stockByProduct.controle),
      };
    } else if (typeof data.stock === "number" && Number.isFinite(data.stock)) {
      fallback.stockByProduct = splitLegacyStock(data.stock);
    }
    fallback.names = normalizeNames(
      Array.isArray(data.names)
        ? data.names.map((n: unknown) => (typeof n === "string" ? n : ""))
        : fallback.names,
    );
    return fallback;
  } catch {
    return fallback;
  }
}
export function saveProgress(progress: Progress) {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    /* Storage may be disabled or full; play remains available. */
  }
}
export function purchase(progress: Progress, key: EpiSlot | ModuleKey | FleetKey): Progress {
  if (key === "agv") {
    const current = progress.agv;
    if (current >= 3) return progress;
    const price = AGV_PRICES[current + 1] ?? Infinity;
    if (progress.coins < price) return progress;
    return {
      ...progress,
      coins: progress.coins - price,
      agv: current + 1,
    };
  }
  const epi = EPI_SLOTS.includes(key as EpiSlot);
  const current = epi ? progress.purchased[key as EpiSlot] : progress.modules[key as ModuleKey];
  if (current >= 3) return progress;
  const price = epi
    ? (EPI_PRICES[current + 1] ?? Infinity)
    : MODULES[key as ModuleKey].price * (current + 1);
  if (progress.coins < price) return progress;
  return {
    ...progress,
    coins: progress.coins - price,
    purchased: epi ? { ...progress.purchased, [key]: current + 1 } : progress.purchased,
    modules: epi ? progress.modules : { ...progress.modules, [key]: current + 1 },
  };
}
