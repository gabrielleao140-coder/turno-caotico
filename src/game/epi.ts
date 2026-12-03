import type { TileKind } from "./sim/types";

export type EpiSlot = "luvas" | "mascara" | "botas";
export type Equipment = Record<EpiSlot, number>;
export const EPI_SLOTS: EpiSlot[] = ["luvas", "mascara", "botas"];
export const EPI_LABELS: Record<EpiSlot, string> = {
  luvas: "Luvas",
  mascara: "Máscara de solda",
  botas: "Botas",
};
export const EPI_LEVELS = ["Sem EPI", "Básico", "Industrial", "Cyber-Tech"];
export const EPI_SPEED = [1, 1.1, 1.3, 1.6];
export const EPI_PRICES = [0, 0, 80, 180];
export const MODULES = {
  turbo: { name: "Esteira Turbo", price: 120, detail: "Transferência −0,6 s por nível" },
  bateria: { name: "Bateria Reserva", price: 100, detail: "Apagão −1 s por nível" },
  drone: { name: "Drone de Transferência", price: 160, detail: "Transferência −0,8 s por nível" },
};
export type ModuleKey = keyof typeof MODULES;
export type Modules = Record<ModuleKey, number>;
export function requiredEpi(kind: TileKind): EpiSlot | undefined {
  return kind === "press"
    ? "luvas"
    : kind === "weld"
      ? "mascara"
      : kind === "assembly"
        ? "botas"
        : undefined;
}
export function emptyEquipment(): Equipment {
  return { luvas: 0, mascara: 0, botas: 0 };
}
