import { ArrowUpRight, Boxes, Eye, Gauge, Package, PackageCheck } from "lucide-react";
import { PRODUCT_COLOR_NAME, PRODUCT_COLORS, PRODUCT_LABEL } from "../sim/items";
import { FORK_LEVEL2_MIN } from "../sim/logistics";
import { useUI } from "../store";

export function LogisticsHud() {
  const hud = useUI((s) => s.hud.logistics);
  const forkliftCabin = useUI((s) => s.forkliftCabin);
  if (!hud || hud.splitActive) return null;
  return (
    <>
      <div className="plate absolute left-3 top-3 max-w-60 rounded-md px-2.5 py-2 text-xs">
        {hud.mode === "warehouse" ? (
          <>
            <div className="flex items-center gap-2">
              <Boxes className="h-3.5 w-3.5" />
              <span className="text-dock-azul" title="Caixas azuis">
                ■ {hud.blue}
              </span>
              <span className="text-dock-laranja" title="Caixas laranjas">
                ■ {hud.orange}
              </span>
              <span className="text-muted-foreground">/ 6</span>
            </div>
            {hud.forkHeight !== null && (
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <span
                  className={hud.forkHeight > FORK_LEVEL2_MIN ? "text-success" : "text-primary"}
                >
                  Garfo ↕ {hud.forkHeight.toFixed(1)} m
                </span>
                {hud.forkHeight > FORK_LEVEL2_MIN && (
                  <span className="rounded bg-success/20 px-1 text-[10px] font-bold uppercase text-success">
                    Nível 2
                  </span>
                )}
              </div>
            )}
            {hud.vehicleSpeed !== null && (
              <div className="mt-1 flex items-center justify-between gap-2 text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Gauge className="h-3.5 w-3.5" /> {hud.vehicleSpeed.toFixed(1)} m/s
                </span>
                {hud.forkHeight !== null && (
                  <span className="flex items-center gap-1 text-[11px] text-foreground">
                    <Eye className="h-3 w-3" /> {forkliftCabin ? "Cabine" : "3ª pessoa"} · C
                  </span>
                )}
              </div>
            )}
            {hud.jackProduct && (
              <div className="mt-1.5 flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-sm border border-white/30"
                  style={{ background: PRODUCT_COLORS[hud.jackProduct] }}
                />
                <span>
                  Paleteira {PRODUCT_COLOR_NAME[hud.jackProduct]} · {PRODUCT_LABEL[hud.jackProduct]}
                </span>
              </div>
            )}
            {hud.carriedProduct && (
              <div className="mt-1 flex items-center justify-between gap-1.5">
                <span className="flex items-center gap-1.5">
                  <Package
                    className="h-3.5 w-3.5 shrink-0"
                    style={{ color: PRODUCT_COLORS[hud.carriedProduct] }}
                  />
                  <span>
                    {PRODUCT_LABEL[hud.carriedProduct]}
                    {hud.carriedDest ? ` · Casa ${hud.carriedDest}` : ""}
                  </span>
                </span>
                {hud.aligned && (
                  <span className="rounded bg-success/20 px-1 text-[10px] font-bold uppercase text-success">
                    Alinhado
                  </span>
                )}
              </div>
            )}
            {hud.guide && (
              <div
                className={`mt-1.5 flex items-center gap-1 ${hud.guide.color === "azul" ? "text-dock-azul" : "text-dock-laranja"}`}
              >
                <ArrowUpRight className="h-3.5 w-3.5" /> Casa {hud.guide.color} ·{" "}
                {Math.round(hud.guide.distance)} m
              </div>
            )}
          </>
        ) : (
          <div className="flex items-center gap-1.5">
            <PackageCheck className="h-3.5 w-3.5 text-success" /> {hud.distributed} distribuídos
          </div>
        )}
      </div>
      {hud.firstPerson && (
        <div className="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-foreground/80 bg-foreground/25 shadow-sm" />
      )}
    </>
  );
}
