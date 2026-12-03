import { ArrowLeft, Bot, Coins, HardHat, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EPI_LABELS, EPI_LEVELS, EPI_PRICES, EPI_SLOTS, MODULES, type ModuleKey } from "../epi";
import { AGV_DETAILS, AGV_LEVELS, AGV_PRICES } from "../fleet";
import { useUI } from "../store";

export function Workshop() {
  const progress = useUI((s) => s.progress);
  const buy = useUI((s) => s.buy);
  return (
    <main className="min-h-screen bg-background px-6 py-10">
      <div className="mx-auto max-w-4xl">
        <Button variant="outline" onClick={() => useUI.setState({ screen: "menu" })}>
          <ArrowLeft /> Voltar ao menu
        </Button>
        <header className="my-8 flex items-center justify-between gap-4">
          <div>
            <p className="font-bold uppercase text-primary">Turno Caótico</p>
            <h1 className="font-display text-6xl font-black uppercase">Oficina</h1>
          </div>
          <span className="flex items-center gap-2 font-display text-3xl font-bold text-primary">
            <Coins /> {progress.coins}
          </span>
        </header>
        <h2 className="mb-4 flex items-center gap-2 font-display text-3xl font-bold">
          <HardHat /> Equipamentos de proteção
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {EPI_SLOTS.map((slot) => {
            const level = progress.purchased[slot];
            const price = EPI_PRICES[level + 1] ?? 0;
            return (
              <article key={slot} className="plate rounded-md p-5">
                <h3 className="font-display text-2xl font-bold">{EPI_LABELS[slot]}</h3>
                <p className="my-3 text-primary">{EPI_LEVELS[level]} · comprado</p>
                <p className="mb-4 text-sm text-muted-foreground">
                  {level < 3 ? `Próximo: ${EPI_LEVELS[level + 1]}` : "Nível máximo"}
                </p>
                <Button
                  className="w-full"
                  disabled={level >= 3 || progress.coins < price}
                  onClick={() => buy(slot)}
                >
                  {level >= 3
                    ? "Cyber-Tech adquirido"
                    : `${price} coins · ${progress.coins < price ? "Bloqueado" : "Melhorar"}`}
                </Button>
              </article>
            );
          })}
        </div>
        <h2 className="mb-4 mt-10 flex items-center gap-2 font-display text-3xl font-bold">
          <Wrench /> Módulos da fábrica
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {(Object.keys(MODULES) as ModuleKey[]).map((key) => {
            const module = MODULES[key];
            const level = progress.modules[key];
            const price = module.price * (level + 1);
            return (
              <article key={key} className="plate rounded-md p-5">
                <h3 className="font-display text-2xl font-bold">{module.name}</h3>
                <p className="my-3 text-primary">
                  Nível {level}/3 · {level > 0 ? "Equipado" : "Não comprado"}
                </p>
                <p className="mb-4 text-sm text-muted-foreground">{module.detail}</p>
                <Button
                  className="w-full"
                  disabled={level >= 3 || progress.coins < price}
                  onClick={() => buy(key)}
                >
                  {level >= 3
                    ? "Equipado · nível máximo"
                    : `${price} coins · ${progress.coins < price ? "Bloqueado" : "Comprar"}`}
                </Button>
              </article>
            );
          })}
        </div>
        <h2 className="mb-4 mt-10 flex items-center gap-2 font-display text-3xl font-bold">
          <Bot /> Frota
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {(() => {
            const level = progress.agv;
            const price = AGV_PRICES[level + 1] ?? 0;
            return (
              <article className="plate rounded-md p-5">
                <h3 className="font-display text-2xl font-bold">AGV</h3>
                <p className="my-3 text-primary">{AGV_LEVELS[level]}</p>
                <p className="mb-4 text-sm text-muted-foreground">{AGV_DETAILS[level]}</p>
                <Button
                  className="w-full"
                  disabled={level >= 3 || progress.coins < price}
                  onClick={() => buy("agv")}
                >
                  {level >= 3
                    ? "Frota completa · nível máximo"
                    : `${price} coins · ${progress.coins < price ? "Bloqueado" : level === 0 ? "Comprar" : "Melhorar"}`}
                </Button>
              </article>
            );
          })()}
        </div>
      </div>
    </main>
  );
}
