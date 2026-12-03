import { describe, expect, it } from "vitest";
import { T } from "./constants";
import { createGame, makeItem, place, step, tileAt } from "./game";
import { nextHints, wantedComponent } from "./hints";
import { LEVEL_1 } from "./level1";
import { EMPTY_INPUT } from "./types";

const idle = [EMPTY_INPUT, EMPTY_INPUT];
function run(g: ReturnType<typeof createGame>, seconds: number) {
  const dt = 1 / 60;
  for (let t = 0; t < seconds; t += dt) step(g, dt, idle);
}
function playing() {
  const g = createGame(LEVEL_1, 2);
  run(g, T.COUNTDOWN + 0.05);
  return g;
}
const shared = (g: ReturnType<typeof createGame>) => nextHints(g).find((h) => h.player === null);
const forPlayer = (g: ReturnType<typeof createGame>, id: number) =>
  nextHints(g).find((h) => h.player === id);

describe("dicas de jogo", () => {
  it("no pré-jogo só a dica de leitura de pedido aparece", () => {
    const g = createGame(LEVEL_1, 2);
    const hints = nextHints(g);
    expect(hints).toHaveLength(1);
    expect(hints[0]!.player).toBeNull();
    expect(hints[0]!.text).toContain("pedido");
  });

  it("prensa travada vira aviso da equipe: sucata na lixeira", () => {
    const g = playing();
    const press = tileAt(g, 1, 3)!;
    place(g, press, makeItem(g, "chapa"));
    run(g, T.PRESS_TIME + T.PRESS_OVERTIME + 0.1);
    const s = shared(g);
    expect(s?.text).toContain("lixeira");
    expect(s?.tone).toBe("warn");
  });

  it("quem segura chapa é mandado à prensa, e sucata à lixeira", () => {
    const g = playing();
    g.players[0]!.held = makeItem(g, "chapa");
    expect(forPlayer(g, 0)?.text).toContain("prensa");
    g.players[0]!.held = makeItem(g, "sucata");
    expect(forPlayer(g, 0)?.text).toContain("lixeira");
  });

  it("caixa sem etiqueta vai à etiquetadora; etiquetada, à doca da cor", () => {
    const g = playing();
    g.players[1]!.held = makeItem(g, "caixa", { product: "radio", label: null });
    expect(forPlayer(g, 1)?.text.toLowerCase()).toContain("etiquet");
    g.players[1]!.held = makeItem(g, "caixa", { product: "radio", label: "laranja" });
    expect(forPlayer(g, 1)?.text).toContain("doca laranja");
  });

  it("montagem com carcaça pede a peça que o primeiro pedido quer", () => {
    const g = playing();
    expect(g.orders[0]!.product).toBe("lanterna");
    expect(wantedComponent(g, "carcaca")).toBe("bateria");
    place(g, tileAt(g, 8, 1)!, makeItem(g, "carcaca"));
    expect(forPlayer(g, 0)?.text).toContain("bateria");
  });

  it("mãos vazias com a esteira cheia mandam buscar matéria-prima", () => {
    const g = playing();
    run(g, 8);
    expect(forPlayer(g, 0)?.text).toContain("esteira");
  });
});
