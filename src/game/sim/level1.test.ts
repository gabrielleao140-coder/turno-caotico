import { describe, expect, it } from "vitest";
import { LEVEL_1 } from "./level1";

describe("Fase 1-1 · turno de 5 minutos", () => {
  it("o turno dura 5 minutos", () => {
    expect(LEVEL_1.duration).toBe(300);
  });

  it("tem três apagões, todos terminando antes do fim do turno", () => {
    expect(LEVEL_1.outages).toHaveLength(3);
    for (const o of LEVEL_1.outages) expect(o.at + o.duration).toBeLessThan(LEVEL_1.duration);
  });

  it("metas de estrelas sobem em ordem", () => {
    const [a, b, c] = LEVEL_1.stars;
    expect(a).toBeLessThan(b);
    expect(b).toBeLessThan(c);
  });
});
