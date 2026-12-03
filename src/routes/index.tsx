import { createFileRoute } from "@tanstack/react-router";
import { GameApp } from "@/game/GameApp";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Turno Caótico — produção, entrega e distribuição" },
      {
        name: "description",
        content:
          "Party game cooperativo de logística: produza, armazene, entregue e distribua cargas com Lumi e Beni.",
      },
      { property: "og:title", content: "Turno Caótico — party game cooperativo de logística" },
      {
        property: "og:description",
        content:
          "Produza, armazene, entregue e distribua cargas em três fases cooperativas. 1 a 4 jogadores.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: GameApp,
});
