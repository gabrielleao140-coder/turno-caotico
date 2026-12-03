import { beforeEach, describe, expect, it } from "vitest";
import { PROGRESS_KEY, defaultProgress, purchase, readProgress } from "./progress";

describe("progresso e compra da frota (AGV)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("save antigo sem o campo agv assume nível 0", () => {
    localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({
        coins: 200,
        purchased: { luvas: 2, mascara: 1, botas: 1 },
        modules: { turbo: 1, bateria: 0, drone: 0 },
        unlocked: 2,
      }),
    );
    const p = readProgress();
    expect(p.agv).toBe(0);
    expect(p.coins).toBe(200);
    expect(p.purchased.luvas).toBe(2);
  });

  it("não compra AGV sem coins suficientes", () => {
    const p = { ...defaultProgress(), coins: 149 };
    expect(purchase(p, "agv")).toEqual(p);
  });

  it("compra níveis 1, 2 e 3 com 150, 220 e 320 coins e respeita o nível máximo", () => {
    let p = { ...defaultProgress(), coins: 700 };
    p = purchase(p, "agv");
    expect(p.agv).toBe(1);
    expect(p.coins).toBe(550);

    p = purchase(p, "agv");
    expect(p.agv).toBe(2);
    expect(p.coins).toBe(330);

    p = purchase(p, "agv");
    expect(p.agv).toBe(3);
    expect(p.coins).toBe(10);

    expect(purchase(p, "agv")).toEqual(p);
  });

  it("migra save antigo com stock numérico dividindo igualmente por produto", () => {
    localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({
        coins: 50,
        stock: 9,
      }),
    );
    expect(readProgress().stockByProduct).toEqual({ lanterna: 3, radio: 3, controle: 3 });

    localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({
        coins: 50,
        stock: 8,
      }),
    );
    expect(readProgress().stockByProduct).toEqual({ lanterna: 3, radio: 3, controle: 2 });
  });

  it("lê e preserva stockByProduct no formato novo", () => {
    localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({
        stockByProduct: { lanterna: 7, radio: 2, controle: 5 },
      }),
    );
    expect(readProgress().stockByProduct).toEqual({ lanterna: 7, radio: 2, controle: 5 });
  });
});
