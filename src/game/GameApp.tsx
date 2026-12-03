import { useEffect, useMemo } from "react";
import { attachKeyboard } from "./input";
import { setMuted as setAudioMuted } from "./audio";
import { disconnectRoom } from "./network";
import { GameCanvas } from "./scene/GameCanvas";
import { PerfOverlay } from "./scene/PerfOverlay";
import { isPerfEnabled } from "./scene/runtime";
import { createGame } from "./sim/game";
import { LEVELS } from "./levels";
import { configureRun } from "./sim/evolution";
import { configureWarehouseStock } from "./sim/logistics";
import { configureFleet } from "./sim/warehouse";
import { Workshop } from "./ui/Workshop";
import { useUI } from "./store";
import { Hud, PauseOverlay } from "./ui/Hud";
import { HowTo } from "./ui/HowTo";
import { LogisticsHowTo } from "./ui/LogisticsHowTo";
import { Menu } from "./ui/Menu";
import { Results } from "./ui/Results";

function Run() {
  const runId = useUI((s) => s.runId);
  const players = useUI((s) => s.players);
  const screen = useUI((s) => s.screen);
  const selectedLevel = useUI((s) => s.selectedLevel);
  const paused = useUI((s) => s.paused);
  const onlineDisconnected = useUI((s) => s.onlineDisconnected);
  const toMenu = useUI((s) => s.toMenu);
  const game = useMemo(() => {
    const level = LEVELS[selectedLevel] ?? LEVELS[0];
    if (!level) throw new Error("Fase indisponível");
    const ui = useUI.getState();
    const run = ui.onlineRun;
    const g = createGame(level, players, run ? run.seed : level.seed + runId);
    const cfg = run ? run.config : ui.progress;
    const agvLevel = run ? run.config.agvLevel : ui.progress.agv;
    configureRun(g, {
      names: cfg.names,
      purchased: cfg.purchased,
      modules: cfg.modules,
      reduced: cfg.reduced,
      agv: agvLevel,
    });
    configureWarehouseStock(g, cfg.stockByProduct);
    configureFleet(g, agvLevel);
    return g;
  }, [runId]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="fixed inset-0 overflow-hidden bg-background">
      <GameCanvas key={runId} game={game} />
      {screen === "game" && (
        <div className="pointer-events-none absolute inset-0 z-10">
          <Hud />
        </div>
      )}
      {screen === "game" && isPerfEnabled() && <PerfOverlay />}
      {paused && !onlineDisconnected && (
        <div className="absolute inset-0 z-30">
          <PauseOverlay />
        </div>
      )}
      {screen === "results" && !onlineDisconnected && (
        <div className="absolute inset-0 z-30">
          <Results />
        </div>
      )}
      {onlineDisconnected && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-background/80 backdrop-blur-sm">
          <div className="plate w-80 rounded-lg p-6 text-center">
            <div className="font-display text-3xl font-black uppercase text-destructive">
              Conexão encerrada
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              A conexão com o outro jogador caiu. Volte ao menu para abrir uma nova sala ou jogar
              localmente.
            </p>
            <button
              className="btn-industrial mt-5 w-full"
              onClick={() => {
                disconnectRoom();
                toMenu();
              }}
            >
              Voltar ao menu
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function GameApp() {
  const screen = useUI((s) => s.screen);
  const muted = useUI((s) => s.muted);
  const tutorial = useUI((s) => s.tutorial);
  const selectedLevel = useUI((s) => s.selectedLevel);

  useEffect(() => {
    useUI.getState().hydrateProgress();
    return attachKeyboard();
  }, []);
  useEffect(() => {
    // Dev deep link: /?play&players=2 skips the menu.
    if (!import.meta.env.DEV) return;
    const q = new URLSearchParams(location.search);
    if (q.has("play")) {
      if (q.has("level"))
        useUI.setState({
          selectedLevel: Math.max(0, Math.min(2, Number(q.get("level") ?? 1) - 1)),
        });
      useUI.getState().setPlayers(Math.max(1, Math.min(4, Number(q.get("players") ?? 2))));
      useUI.getState().start();
    }
  }, []);
  useEffect(() => setAudioMuted(muted), [muted]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useUI.getState();
      if (e.code === "Escape" && s.screen === "game") s.setPaused(!s.paused);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      {screen === "menu" ? <Menu /> : screen === "workshop" ? <Workshop /> : <Run />}
      {tutorial && (selectedLevel === 0 ? <HowTo /> : <LogisticsHowTo level={selectedLevel} />)}
    </>
  );
}
