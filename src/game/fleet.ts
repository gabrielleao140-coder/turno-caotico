export type FleetKey = "agv";

export const AGV_PRICES = [0, 150, 220, 320] as const;

export const AGV_LEVELS = [
  "Não adquirido",
  "Nível 1 · 1 carga (1,05 m/s)",
  "Nível 2 · 2 cargas (1,7 m/s)",
  "Nível 3 · 2 AGVs (+ expedição)",
] as const;

export const AGV_DETAILS = [
  "Autômato de recebimento para o estoque (1 carga, 1,05 m/s)",
  "Acelera para 1,7 m/s e transporta até 2 cargas por viagem",
  "Acrescenta o AGV 2 levando paletes do estoque à expedição",
  "Frota completa equipada para o turno",
] as const;
