import type { Game } from "../sim/game";

/** The live game for the current run. Scene components read it inside useFrame. */
export const runtime: { game: Game | null; lookX: number; lookY: number } = {
  game: null,
  lookX: 0,
  lookY: 0,
};

export { DOCK_COLORS, PLAYER_COLORS } from "../colors";

let cachedPerfFlag: boolean | null = null;

export function isPerfEnabled(): boolean {
  if (cachedPerfFlag !== null) return cachedPerfFlag;
  if (typeof window === "undefined") return false;
  cachedPerfFlag = new URLSearchParams(window.location.search).get("perf") === "1";
  return cachedPerfFlag;
}
