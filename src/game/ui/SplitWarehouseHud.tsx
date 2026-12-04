import {
  ArrowUpRight,
  Boxes,
  Coins,
  Eye,
  Gauge,
  Package,
  Pause,
  Volume2,
  VolumeX,
} from "lucide-react";
import { PLAYER_COLORS } from "../colors";
import { computeSplitLayout } from "../scene/splitLayout";
import { EventEdgeArrowsHud } from "./EventEdgeArrowsHud";
import { PRODUCT_COLOR_NAME, PRODUCT_COLORS, PRODUCT_LABEL } from "../sim/items";
import { FORK_LEVEL2_MIN } from "../sim/logistics";
import {
  DELIVERY_COLORS,
  HALL,
  HOUSES,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  ZONE_LIST,
} from "../sim/warehouseWorld";
import { useUI, type SplitPlayerHud, type WarehouseMinimap } from "../store";

function fmt(s: number) {
  const m = Math.floor(s / 60);
  const ss = Math.floor(s % 60);
  return `${m}:${ss.toString().padStart(2, "0")}`;
}

function QuadrantMiniHud({
  ph,
  name,
  hintText,
  hintTone,
  blue,
  orange,
}: {
  ph: SplitPlayerHud;
  name: string;
  hintText: string | null;
  hintTone: "info" | "warn";
  blue: number;
  orange: number;
}) {
  const color = PLAYER_COLORS[ph.id] ?? "#ffffff";
  return (
    <>
      <div
        className="plate absolute left-2 top-2 max-w-[82%] rounded-md border px-2 py-1 text-[11px]"
        style={{ borderColor: color }}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
          <span className="font-display text-sm font-black uppercase" style={{ color }}>
            {name}
          </span>
          {ph.inTruck && (
            <span className="flex items-center gap-1 text-muted-foreground">
              · <Boxes className="h-3 w-3" />
              <span className="text-dock-azul">■ {blue}</span>
              <span className="text-dock-laranja">■ {orange}</span>
            </span>
          )}
          {ph.forkHeight !== null && (
            <span className={ph.forkHeight > FORK_LEVEL2_MIN ? "text-success" : "text-primary"}>
              · Garfo {ph.forkHeight.toFixed(1)}m{ph.forkHeight > FORK_LEVEL2_MIN ? " (N2)" : ""}
            </span>
          )}
          {ph.vehicleSpeed !== null && (
            <span className="flex items-center gap-0.5 text-muted-foreground">
              · <Gauge className="h-3 w-3" /> {ph.vehicleSpeed.toFixed(1)}
            </span>
          )}
          {ph.inForklift && (
            <span className="flex items-center gap-0.5 text-foreground">
              · <Eye className="h-3 w-3" /> {ph.forkliftCabin ? "Cabine" : "3ª"}
            </span>
          )}
        </div>
        {(ph.jackProduct || ph.carriedProduct || ph.guide) && (
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            {ph.jackProduct && (
              <span className="flex items-center gap-1">
                <span
                  className="h-2 w-2 rounded-sm border border-white/30"
                  style={{ background: PRODUCT_COLORS[ph.jackProduct] }}
                />
                {PRODUCT_COLOR_NAME[ph.jackProduct]}
              </span>
            )}
            {ph.carriedProduct && (
              <span className="flex items-center gap-1 font-semibold">
                <Package
                  className="h-3 w-3 shrink-0"
                  style={{ color: PRODUCT_COLORS[ph.carriedProduct] }}
                />
                {PRODUCT_LABEL[ph.carriedProduct]}
                {ph.carriedDest ? ` (${ph.carriedDest})` : ""}
              </span>
            )}
            {ph.aligned && (
              <span className="rounded bg-success/20 px-1 text-[10px] font-bold uppercase text-success">
                Alinhado
              </span>
            )}
            {ph.guide && (
              <span
                className={`flex items-center gap-0.5 font-semibold ${
                  ph.guide.color === "azul" ? "text-dock-azul" : "text-dock-laranja"
                }`}
              >
                <ArrowUpRight className="h-3 w-3" /> Casa {ph.guide.color} ·{" "}
                {Math.round(ph.guide.distance)}m
              </span>
            )}
          </div>
        )}
      </div>

      {ph.firstPerson && (
        <div className="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-foreground/80 bg-foreground/25 shadow-sm" />
      )}

      {hintText && (
        <div
          className={`plate absolute bottom-2 left-1/2 max-w-[92%] -translate-x-1/2 truncate rounded px-2 py-0.5 text-[11px] font-semibold ${
            hintTone === "warn" ? "ring-1 ring-destructive text-destructive" : "text-foreground"
          }`}
        >
          {hintText}
        </div>
      )}
    </>
  );
}

function MinimapScoreQuad({ minimap }: { minimap: WarehouseMinimap | null }) {
  const evolution = useUI((s) => s.hud.evolution);
  const logistics = useUI((s) => s.hud.logistics);
  const names = useUI((s) => s.progress.names);
  const contract = evolution?.missions[0];

  return (
    <div className="flex h-full w-full flex-col justify-between bg-background/95 p-3">
      <div className="flex items-center justify-between gap-2 border-b border-border pb-1.5">
        <span className="font-display text-sm font-black uppercase tracking-wider text-primary">
          Mapa & Placar
        </span>
        {evolution && (
          <div className="flex items-center gap-3 text-xs">
            <span className="flex items-center gap-1 font-bold text-primary">
              <Coins className="h-3.5 w-3.5" /> {evolution.coins}
            </span>
            {contract && (
              <span className="tabular font-bold text-foreground">
                Contrato {contract.current}/{contract.target}
              </span>
            )}
          </div>
        )}
      </div>

      {minimap && (
        <svg
          viewBox={`0 0 ${WORLD_WIDTH} ${WORLD_HEIGHT}`}
          className="my-1.5 min-h-0 w-full flex-1 rounded border border-border bg-[#192024]"
          preserveAspectRatio="xMidYMid meet"
        >
          <rect
            x={HALL.x0}
            y={HALL.z0}
            width={HALL.x1 - HALL.x0 + 1}
            height={HALL.z1 - HALL.z0 + 1}
            fill="#242e34"
            stroke="#4c5c66"
            strokeWidth={0.4}
          />
          {ZONE_LIST.map((z) => (
            <g key={z.id}>
              <rect
                x={z.x0}
                y={z.z0}
                width={z.x1 - z.x0 + 1}
                height={z.z1 - z.z0 + 1}
                fill="#33434c"
                fillOpacity={0.5}
                stroke="#647882"
                strokeWidth={0.25}
              />
              <text
                x={(z.x0 + z.x1) / 2}
                y={(z.z0 + z.z1) / 2}
                fill="#cbd5e1"
                fontSize={2}
                fontWeight="bold"
                textAnchor="middle"
                dominantBaseline="middle"
              >
                {z.name.toUpperCase()}
              </text>
            </g>
          ))}
          {HOUSES.map((h, i) => (
            <rect
              key={i}
              x={h.x - h.w / 2}
              y={h.z - h.d / 2}
              width={h.w}
              height={h.d}
              fill={DELIVERY_COLORS[h.color]}
              fillOpacity={0.65}
            />
          ))}
          {minimap.cargo.map((c, i) => (
            <circle
              key={i}
              cx={c.x}
              cy={c.z}
              r={c.held ? 0.55 : 0.75}
              fill={PRODUCT_COLORS[c.product]}
              opacity={c.held ? 0.65 : 0.95}
            />
          ))}
          <rect
            x={minimap.forklift.x - 0.8}
            y={minimap.forklift.z - 0.8}
            width={1.6}
            height={1.6}
            fill="#f2b705"
            rx={0.3}
          />
          <rect
            x={minimap.truck.x - 1.2}
            y={minimap.truck.z - 1.4}
            width={2.4}
            height={2.8}
            fill="#e8e3d7"
            rx={0.35}
          />
          {minimap.players.map((p) => (
            <circle
              key={p.id}
              cx={p.x}
              cy={p.z}
              r={1.1}
              fill={PLAYER_COLORS[p.id] ?? "#ffffff"}
              stroke="#0f1417"
              strokeWidth={0.35}
            />
          ))}
        </svg>
      )}

      <div className="grid grid-cols-3 gap-1.5 text-[11px]">
        {(evolution?.workers ?? []).map((w, i) => (
          <div key={i} className="rounded bg-secondary/60 px-2 py-1">
            <div className="flex items-center gap-1 font-display font-bold">
              <span
                className="h-2 w-2 rounded-full"
                style={{ background: PLAYER_COLORS[i] ?? "#fff" }}
              />
              <span className="truncate" style={{ color: PLAYER_COLORS[i] ?? "#fff" }}>
                {w.name || names[i]}
              </span>
            </div>
            <div className="text-[10px] text-muted-foreground">
              Entregas: <b className="text-foreground">{w.delivered}</b> · Inf:{" "}
              <b className="text-destructive">{w.infractions}</b>
            </div>
          </div>
        ))}
        {logistics && !evolution && (
          <div className="col-span-3 text-muted-foreground">
            Armazenados: {logistics.stored} · Expedidos: {logistics.expedited}
          </div>
        )}
      </div>
    </div>
  );
}

export function SplitWarehouseHud() {
  const logistics = useUI((s) => s.hud.logistics);
  const timeLeft = useUI((s) => s.hud.timeLeft);
  const score = useUI((s) => s.hud.score);
  const phase = useUI((s) => s.hud.phase);
  const hints = useUI((s) => s.hud.hints);
  const evolution = useUI((s) => s.hud.evolution);
  const names = useUI((s) => s.onlineRun?.config.names ?? s.progress.names);
  const muted = useUI((s) => s.muted);
  const setMuted = useUI((s) => s.setMuted);
  const setPaused = useUI((s) => s.setPaused);

  if (!logistics?.splitActive) return null;

  const layout = computeSplitLayout(logistics.playerHuds.length, 1000, 1000);
  const sharedHint = hints.find((h) => h.player === null) ?? null;
  const contract = evolution?.missions[0];
  const lowTime = timeLeft <= 15 && phase === "playing";

  return (
    <>
      {layout.viewports.map((vp) => {
        const ph = logistics.playerHuds[vp.player];
        if (!ph) return null;
        const playerHint = hints.find((h) => h.player === vp.player) ?? null;
        return (
          <div
            key={vp.player}
            className="absolute overflow-hidden"
            style={{
              left: `${vp.leftPct}%`,
              top: `${vp.topPct}%`,
              width: `${vp.wPct}%`,
              height: `${vp.hPct}%`,
              boxShadow: `inset 0 0 0 2px ${PLAYER_COLORS[vp.player] ?? "#ffffff"}`,
            }}
          >
            <QuadrantMiniHud
              ph={ph}
              name={names[vp.player] ?? `Jogador ${vp.player + 1}`}
              hintText={playerHint?.text ?? null}
              hintTone={playerHint?.tone ?? "info"}
              blue={logistics.blue}
              orange={logistics.orange}
            />
            <EventEdgeArrowsHud slotIndex={vp.player} />
          </div>
        );
      })}

      {layout.extraQuad && (
        <div
          className="absolute overflow-hidden border-l-2 border-t-2 border-border"
          style={{
            left: `${layout.extraQuad.leftPct}%`,
            top: `${layout.extraQuad.topPct}%`,
            width: `${layout.extraQuad.wPct}%`,
            height: `${layout.extraQuad.hPct}%`,
          }}
        >
          <MinimapScoreQuad minimap={logistics.minimap} />
        </div>
      )}

      {/* Barra compartilhada superior no modo dividido */}
      <div className="pointer-events-auto absolute left-1/2 top-1.5 z-10 flex -translate-x-1/2 items-center gap-3 rounded-md border border-border bg-background/90 px-3 py-1 text-xs shadow-lg">
        <span className={`tabular font-bold ${lowTime ? "text-destructive" : "text-foreground"}`}>
          {fmt(timeLeft)}
        </span>
        <span className="tabular font-bold text-primary">{score} pts</span>
        {contract && (
          <span className="tabular text-muted-foreground">
            Contrato{" "}
            <b className="text-foreground">
              {contract.current}/{contract.target}
            </b>
          </span>
        )}
        {evolution && (
          <span className="flex items-center gap-1 font-bold text-primary">
            <Coins className="h-3.5 w-3.5" /> {evolution.coins}
          </span>
        )}
        <div className="flex gap-1">
          <button
            aria-label={muted ? "Ativar som" : "Silenciar"}
            className="btn-steel px-2 py-1"
            onClick={() => setMuted(!muted)}
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
          <button
            aria-label="Pausar"
            className="btn-steel px-2 py-1"
            onClick={() => setPaused(true)}
          >
            <Pause className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {sharedHint && (
        <div
          className={`plate absolute left-1/2 top-11 z-10 -translate-x-1/2 rounded px-3 py-1 text-center font-display text-sm font-extrabold uppercase tracking-wide ${
            sharedHint.tone === "warn" ? "animate-danger ring-2 ring-destructive" : ""
          }`}
        >
          {sharedHint.text}
        </div>
      )}
    </>
  );
}
