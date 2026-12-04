import { ArrowLeft, Play } from "lucide-react";
import { initAudio, play } from "../audio";
import { useUI } from "../store";
import { Button } from "@/components/ui/button";

const CONTENT = [
  null,
  {
    title: "Armazenagem e entrega",
    subtitle: "Os produtos da fase 1 chegam ao recebimento em paletes identificados por cor.",
    steps: [
      [
        "1 · Pegar e soltar com botão",
        "Na paleteira ou empilhadeira, alinhe de frente em baixa velocidade e aperte Espaço (J2: K · controle: A) para pegar. Apertar longe de vagas solta o palete no piso sem multa.",
      ],
      [
        "2 · Paleteiras, Bloco e LIFO",
        "Cada paleteira colorida só pega seu produto; a empilhadeira pega qualquer um. Alinhe à vaga (verde = válida, vermelha = inválida) e aperte Espaço para guardar. No bloco vale LIFO.",
      ],
      [
        "3 · Nível 2 e garfo alto",
        "Piso e nível 1 pedem garfo baixo; o nível 2 exige empilhadeira com o garfo acima de 0,9 m (R/F ou ]/[).",
      ],
      [
        "4 · Expedição por destino",
        "Após armazenar, leve o palete à faixa da Expedição da cor certa (Casa Azul ou Laranja), alinhe de frente com garfo baixo e aperte Espaço para expedir.",
      ],
      [
        "5 · Caixas e caminhão",
        "E pega caixas no balcão externo e carrega pela traseira do caminhão (até 6). F (ou Ctrl direito) entra e sai; pare antes de desembarcar.",
      ],
      [
        "6 · Entrega nas casas",
        "Siga a seta até a Casa Azul ou Casa Laranja. Retire a caixa na traseira e entregue com E/ENTER na casa da mesma cor: +50 TurnoCoins.",
      ],
      [
        "7 · AGV e Frota",
        "Adquirido na Oficina antes do turno (níveis 1 a 3). No ponto de carga, E/ENTER deposita uma carga; libere a faixa para o trajeto automático.",
      ],
      [
        "8 · Óleo no piso",
        "A poça permanece no piso até ser limpa. Perto da poça, E/ENTER limpa por 1,5 s e dá +5 coins. Mover ou sofrer interrupção cancela a limpeza.",
      ],
    ],
  },
  {
    title: "Distribuição multimodal",
    subtitle: "Cada caixa ou palete tem uma etiqueta de destino.",
    steps: [
      ["1 · Leia", "Confira se a etiqueta pede Rodoviário, Ferroviário, Aéreo ou Marítimo."],
      [
        "2 · Transporte",
        "Caixas vão à mão com Espaço ou E (Beni: K ou ENTER). Paletes vão na paleteira: E/ENTER conecta e solta.",
      ],
      ["3 · Distribua", "Leve a carga à área com a mesma cor e sinalização da etiqueta."],
      [
        "4 · Evite infrações",
        "Leia a etiqueta antes de distribuir; modal errado, atraso ou queda de carga tiram pontos. Poças de óleo ficam no piso até serem limpas com E/ENTER.",
      ],
    ],
  },
] as const;

export function LogisticsHowTo({ level }: { level: number }) {
  const start = useUI((s) => s.start);
  const close = useUI((s) => s.closeTutorial);
  const inGame = useUI((s) => s.screen !== "menu");
  const content = CONTENT[level] ?? CONTENT[1];
  if (!content) return null;
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-background/95 backdrop-blur-sm">
      <div className="plate mx-auto my-6 max-w-3xl overflow-hidden rounded-lg">
        <div className="hazard-stripes h-2" />
        <div className="p-5 md:p-7">
          <div className="text-xs font-bold uppercase tracking-[0.3em] text-primary">
            Turno Caótico · briefing da fase {level + 1}
          </div>
          <h2 className="mt-1 font-display text-5xl font-black uppercase">{content.title}</h2>
          <p className="mt-2 text-muted-foreground">{content.subtitle}</p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {content.steps.map(([title, text]) => (
              <section key={title} className="rounded-md bg-background/60 p-4">
                <h3 className="font-display text-xl font-black uppercase text-primary">{title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{text}</p>
              </section>
            ))}
          </div>
          {level === 1 && (
            <div className="mt-5 border-t border-border pt-3 text-sm">
              <strong>Câmera e tela dividida:</strong> em 2–4 jogadores locais, cada um tem seu
              quadrante (1 jogador usa mouse e <b>C</b>/<b>R3</b> na empilhadeira; Jogador 2 gira a
              câmera com <b>,</b> e <b>.</b> ou analógico direito; jogadores 3 e 4 usam controles
              com analógico direito e <b>R3</b>). Esc pausa e libera o mouse.
            </div>
          )}
          <div className="mt-6 flex justify-end gap-2">
            <Button
              variant="outline"
              className="btn-steel"
              onClick={() => {
                play("click");
                close();
              }}
            >
              <ArrowLeft /> Voltar
            </Button>
            <Button
              className="btn-industrial"
              onClick={() => {
                initAudio();
                play("click");
                start();
              }}
            >
              <Play /> {inGame ? "Reiniciar turno" : "Iniciar turno"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
