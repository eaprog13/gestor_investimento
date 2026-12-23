"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { AnimatePresence, type Variants } from "motion/react";
import * as m from "motion/react-m";
import { ArrowDownRight, ArrowUpRight, Pause, RotateCcw, Sparkles, Trophy, X } from "lucide-react";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import { Ripple } from "@/components/motion/Ripple";
import { useInclinacao } from "@/components/motion/TiltCard";
import { ID_RAIZ_APP } from "@/components/ui/raiz-app";
import { formatCurrency, formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Tudo o que a revista mostra — calculado no servidor (dashboard/page.tsx). Percentagens em fração. */
export type StoryData = {
  valorTotal: number;
  investido: number;
  ativos: number;
  ganho: { total: number; percent: number | null; emAberto: number; realizado: number; rendimento: number };
  ano: { ano: number; valor: number; percent: number | null };
  xirr: number | null;
  ganhoReal: { amount: number; percent: number | null } | null;
  melhor: { nome: string; categoria: string; percent: number } | null;
  alocacao: { category: string; value: number; pct: number }[];
  rendimento12m: { amount: number; yield: number | null };
};

const DURACAO_ECRA_S = 6;
const MOLA_SUAVE = { type: "spring", stiffness: 220, damping: 26 } as const;
const SUBIU = "#10b981";
const DESCEU = "#ef4444";

// ── O cartão na página ────────────────────────────────────────────────────

/**
 * "O teu portefólio em revista": um cartão que se inclina em 3D a seguir o
 * rato e, ao abrir, salta dele uma sequência de ecrãs com os números que
 * contam — um de cada vez, ao estilo "stories".
 */
export function PortfolioStoryCard({ data }: { data: StoryData }) {
  const [aberta, setAberta] = useState(false);
  const [origem, setOrigem] = useState({ x: 0, y: 0 });
  const [accent, setAccent] = useState("#2a78d6");
  // cartão largo: poucos graus já se notam bem nas pontas
  const { estilo, brilho, eventos } = useInclinacao(5, "rgba(255,255,255,0.2)");
  const vazio = data.valorTotal <= 0;

  return (
    <>
      <m.button
        type="button"
        disabled={vazio}
        {...eventos}
        onClick={(evento) => {
          // a revista "salta" do sítio do cartão: guarda o desvio até ao centro do ecrã
          const caixa = evento.currentTarget.getBoundingClientRect();
          setOrigem({
            x: caixa.left + caixa.width / 2 - window.innerWidth / 2,
            y: caixa.top + caixa.height / 2 - window.innerHeight / 2,
          });
          // o Motion precisa do valor real da cor (não de var()) para a animar
          const raiz = document.getElementById(ID_RAIZ_APP);
          const cor = raiz ? getComputedStyle(raiz).getPropertyValue("--accent").trim() : "";
          if (cor) setAccent(cor);
          setAberta(true);
        }}
        whileTap={{ scale: 0.98 }}
        style={estilo}
        className="group relative w-full overflow-hidden rounded-3xl bg-[#0c0d12] p-5 text-left text-white shadow-lg shadow-black/20 outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-70 sm:p-6"
      >
        <Manchas cores={["var(--accent)", "#8b5cf6", "#14b8a6"]} />
        <m.span aria-hidden className="pointer-events-none absolute inset-0" style={brilho} />
        <span className="relative flex items-start justify-between gap-3">
          <span>
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/70">
              <Sparkles size={13} aria-hidden /> Em revista
            </span>
            <span className="mt-2 block text-2xl font-bold leading-tight sm:text-3xl">O teu portefólio em revista</span>
            <span className="mt-1 block text-sm text-white/70">
              {vazio ? "Aparece quando houver ativos com valor." : "Os números que contam, um de cada vez."}
            </span>
          </span>
          {!vazio && (
            <span className="shrink-0 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold backdrop-blur transition-colors group-hover:bg-white/25">
              Ver ›
            </span>
          )}
        </span>
        {!vazio && (
          <span className="relative mt-5 flex flex-wrap items-end justify-between gap-3">
            <span className="text-3xl font-bold tabular-nums sm:text-4xl">{formatCurrency(data.valorTotal)}</span>
            {data.ganho.percent !== null && (
              <span className="text-right text-xs text-white/70">
                {comSinal(data.ganho.percent)} desde o início
              </span>
            )}
          </span>
        )}
        <Ripple color="rgba(255,255,255,0.6)" />
      </m.button>

      <StoryDialog data={data} aberta={aberta} onAbertaChange={setAberta} origem={origem} accent={accent} />
    </>
  );
}

function comSinal(fracao: number) {
  return `${fracao > 0 ? "+" : ""}${formatPercent(fracao)}`;
}

type Cores = [string, string, string];

/** Manchas de cor desfocadas que derivam devagar ao fundo (CSS, ".mancha-*" em globals.css). */
function Manchas({ cores }: { cores: Cores }) {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {cores.map((cor, i) => (
        <m.span
          key={i}
          initial={false}
          animate={{ backgroundColor: cor }}
          transition={{ duration: 0.9, ease: "easeInOut" }}
          className={cn(
            "absolute rounded-full opacity-60 blur-3xl",
            i === 0 && "mancha-1 -left-1/4 -top-1/3 h-[80%] w-[80%]",
            i === 1 && "mancha-2 -right-1/4 top-1/4 h-[70%] w-[70%]",
            i === 2 && "mancha-3 -bottom-1/3 left-1/4 h-[60%] w-[60%]",
          )}
        />
      ))}
    </span>
  );
}

// ── Os ecrãs ──────────────────────────────────────────────────────────────

type Ecra = { id: string; cores: Cores; conteudo: ReactNode };

const entrar: Variants = {
  inicio: { opacity: 0, y: 24, filter: "blur(8px)" },
  fim: { opacity: 1, y: 0, filter: "blur(0px)", transition: MOLA_SUAVE },
};

function Kicker({ children }: { children: ReactNode }) {
  return (
    <m.p variants={entrar} className="text-xs font-semibold uppercase tracking-[0.2em] text-white/65">
      {children}
    </m.p>
  );
}

function Grande({ children }: { children: ReactNode }) {
  return (
    <m.div
      variants={entrar}
      className="flex max-w-full items-center gap-2 text-4xl font-black leading-tight tracking-tight tabular-nums [overflow-wrap:anywhere] sm:text-5xl"
    >
      {children}
    </m.div>
  );
}

function Texto({ children }: { children: ReactNode }) {
  return (
    <m.p variants={entrar} className="max-w-xs text-base leading-snug text-white/80">
      {children}
    </m.p>
  );
}

function Nota({ children }: { children: ReactNode }) {
  return (
    <m.p variants={entrar} className="rounded-2xl bg-white/10 px-4 py-3 text-sm text-white/85 backdrop-blur">
      {children}
    </m.p>
  );
}

function Forte({ children }: { children: ReactNode }) {
  return <strong className="text-white">{children}</strong>;
}

function Seta({ positivo }: { positivo: boolean }) {
  const Icone = positivo ? ArrowUpRight : ArrowDownRight;
  return <Icone aria-hidden size={48} strokeWidth={2.5} className={cn("shrink-0", positivo ? "text-emerald-300" : "text-red-300")} />;
}

function conclusao({ xirr, ganhoReal, ganho }: StoryData): string {
  if (ganhoReal && ganhoReal.amount > 0) return "O teu dinheiro está a crescer mais do que os preços.";
  if (ganhoReal && ganho.total > 0) return "Estás a ganhar, mas menos do que a inflação.";
  if (ganho.total > 0) return xirr !== null ? `Estás a ganhar ${formatPercent(xirr)} por ano.` : "Estás a ganhar.";
  if (ganho.total < 0) return "Por agora estás a perder. O que conta é o prazo que escolheste.";
  return "Continua a registar: a história ainda vai no início.";
}

function construirEcras(data: StoryData, accent: string, onRever: () => void, onFechar: () => void): Ecra[] {
  const { ganho, ano, xirr, ganhoReal, melhor, alocacao, rendimento12m } = data;
  const coresGanho = (positivo: boolean): Cores => (positivo ? [SUBIU, accent, "#14b8a6"] : [DESCEU, "#f59e0b", accent]);

  const ecras: Ecra[] = [
    {
      id: "valor",
      cores: [accent, "#8b5cf6", "#0ea5e9"],
      conteudo: (
        <>
          <Kicker>Hoje</Kicker>
          <m.h2 variants={entrar} className="text-3xl font-bold leading-tight">
            O teu portefólio vale
          </m.h2>
          <Grande>
            <AnimatedNumber value={data.valorTotal} from={0} />
          </Grande>
          <Texto>
            em <Forte>{data.ativos}</Forte> {data.ativos === 1 ? "ativo" : "ativos"}, com{" "}
            <Forte>{formatCurrency(data.investido)}</Forte> investidos.
          </Texto>
        </>
      ),
    },
    {
      id: "ganho",
      cores: coresGanho(ganho.total >= 0),
      conteudo: (
        <>
          <Kicker>Desde o início</Kicker>
          <Grande>
            <AnimatedNumber value={ganho.total} from={0} signed />
          </Grande>
          {ganho.percent !== null && (
            <Texto>
              <Forte>{comSinal(ganho.percent)}</Forte> sobre tudo o que investiste.
            </Texto>
          )}
          <Nota>
            Em aberto <Forte>{formatCurrency(ganho.emAberto)}</Forte> · fechado em vendas{" "}
            <Forte>{formatCurrency(ganho.realizado)}</Forte> · dividendos e juros <Forte>{formatCurrency(ganho.rendimento)}</Forte>
          </Nota>
        </>
      ),
    },
  ];

  if (ano.percent !== null) {
    ecras.push({
      id: "ano",
      cores: coresGanho(ano.valor >= 0),
      conteudo: (
        <>
          <Kicker>Em {ano.ano}</Kicker>
          <Grande>
            <Seta positivo={ano.valor >= 0} />
            <AnimatedNumber value={Math.abs(ano.percent)} from={0} format="percentagem" />
          </Grande>
          <Texto>
            {ano.valor >= 0 ? "Ganhaste" : "Perdeste"} <Forte>{formatCurrency(Math.abs(ano.valor))}</Forte> este ano, sem
            contar o que reforçaste.
          </Texto>
        </>
      ),
    });
  }

  if (xirr !== null || ganhoReal) {
    ecras.push({
      id: "ritmo",
      cores: ["#0ea5e9", "#8b5cf6", accent],
      conteudo: (
        <>
          <Kicker>O ritmo</Kicker>
          {xirr !== null && (
            <>
              <Grande>
                <AnimatedNumber value={xirr} from={0} format="percentagem" signed />
              </Grande>
              <Texto>por ano, contando a data de cada movimento.</Texto>
            </>
          )}
          {ganhoReal && (
            <Nota>
              Descontada a inflação, {ganhoReal.amount >= 0 ? "ganhaste" : "perdeste"}{" "}
              <Forte>{formatCurrency(Math.abs(ganhoReal.amount))}</Forte> em euros de hoje.
            </Nota>
          )}
        </>
      ),
    });
  }

  if (melhor) {
    ecras.push({
      id: "melhor",
      cores: ["#f59e0b", accent, "#ec4899"],
      conteudo: (
        <>
          <Kicker>O melhor ativo</Kicker>
          <m.div
            variants={{
              inicio: { scale: 0.3, rotateY: -120, opacity: 0 },
              fim: { scale: 1, rotateY: 0, opacity: 1, transition: { type: "spring", stiffness: 200, damping: 14 } },
            }}
            style={{ transformPerspective: 600 }}
            className="flex h-20 w-20 items-center justify-center rounded-full bg-white text-amber-500 shadow-2xl"
          >
            <Trophy size={38} aria-hidden />
          </m.div>
          <Grande>{melhor.nome}</Grande>
          <Texto>
            <Forte>{comSinal(melhor.percent)}</Forte> em aberto · {melhor.categoria}
          </Texto>
        </>
      ),
    });
  }

  if (alocacao.length > 1) {
    ecras.push({
      id: "alocacao",
      cores: ["#ec4899", "#8b5cf6", accent],
      conteudo: (
        <>
          <Kicker>Onde está o dinheiro</Kicker>
          <m.div variants={entrar} className="flex w-full max-w-xs flex-col gap-4">
            {alocacao.map((fatia, i) => (
              <div key={fatia.category}>
                <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                  <span className="truncate font-semibold">{fatia.category}</span>
                  <span className="tabular-nums text-white/75">{formatPercent(fatia.pct)}</span>
                </div>
                <div className="h-3 overflow-hidden rounded-full bg-white/15">
                  <m.div
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.max(fatia.pct * 100, 2)}%` }}
                    transition={{ ...MOLA_SUAVE, delay: 0.35 + i * 0.12 }}
                    className="h-full rounded-full bg-white"
                  />
                </div>
              </div>
            ))}
          </m.div>
        </>
      ),
    });
  }

  if (rendimento12m.amount > 0) {
    ecras.push({
      id: "rendimento",
      cores: ["#14b8a6", accent, "#f59e0b"],
      conteudo: (
        <>
          <Kicker>Dividendos e juros</Kicker>
          <Grande>
            <AnimatedNumber value={rendimento12m.amount} from={0} />
          </Grande>
          <Texto>
            recebidos nos últimos 12 meses
            {rendimento12m.yield !== null && (
              <>
                {" "}
                — <Forte>{formatPercent(rendimento12m.yield)}</Forte> do valor atual
              </>
            )}
            .
          </Texto>
        </>
      ),
    });
  }

  ecras.push({
    id: "fim",
    cores: [accent, "#f59e0b", "#ec4899"],
    conteudo: (
      <>
        <Kicker>Em resumo</Kicker>
        <m.h2 variants={entrar} className="text-3xl font-bold leading-tight">
          {conclusao(data)}
        </m.h2>
        <m.div variants={entrar} data-sem-toque className="mt-2 flex gap-2">
          <button
            type="button"
            onClick={onRever}
            className="relative inline-flex items-center gap-1.5 overflow-hidden rounded-full bg-white/15 px-4 py-2.5 text-sm font-semibold backdrop-blur transition-colors hover:bg-white/25"
          >
            <RotateCcw size={15} aria-hidden /> Rever
            <Ripple color="rgba(255,255,255,0.6)" />
          </button>
          <button
            type="button"
            onClick={onFechar}
            className="relative inline-flex items-center overflow-hidden rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black transition-transform active:scale-95"
          >
            Fechar
            <Ripple />
          </button>
        </m.div>
      </>
    ),
  });

  return ecras;
}

// ── A revista (ecrã inteiro) ──────────────────────────────────────────────

/**
 * Transição entre ecrãs como as faces de um cubo: o ecrã novo roda a partir
 * da aresta do lado de onde vem, o antigo roda para fora pela aresta oposta.
 * "d" = direção (+1 avançar, -1 recuar).
 */
const cubo: Variants = {
  entra: (d: number) => ({ rotateY: d > 0 ? 75 : -75, x: d > 0 ? "100%" : "-100%", originX: d > 0 ? 0 : 1, opacity: 0.4 }),
  centro: { rotateY: 0, x: "0%", opacity: 1 },
  sai: (d: number) => ({ rotateY: d > 0 ? -75 : 75, x: d > 0 ? "-100%" : "100%", originX: d > 0 ? 1 : 0, opacity: 0.4 }),
};

function StoryDialog({
  data,
  aberta,
  onAbertaChange,
  origem,
  accent,
}: {
  data: StoryData;
  aberta: boolean;
  onAbertaChange: (aberta: boolean) => void;
  origem: { x: number; y: number };
  accent: string;
}) {
  return (
    <Dialog.Root open={aberta} onOpenChange={onAbertaChange}>
      <AnimatePresence>
        {aberta && (
          <Dialog.Portal forceMount container={document.getElementById(ID_RAIZ_APP)}>
            <Dialog.Overlay asChild forceMount>
              <m.div
                className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              />
            </Dialog.Overlay>
            {/* montado de novo a cada abertura: começa sempre no primeiro ecrã */}
            <Revista data={data} origem={origem} accent={accent} onFechar={() => onAbertaChange(false)} />
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}

function Revista({
  data,
  origem,
  accent,
  onFechar,
}: {
  data: StoryData;
  origem: { x: number; y: number };
  accent: string;
  onFechar: () => void;
}) {
  const [atual, setAtual] = useState(0);
  const [direcao, setDirecao] = useState(1);
  const [pausado, setPausado] = useState(false);
  const arrastou = useRef(false);

  const rever = useCallback(() => {
    setDirecao(-1);
    setAtual(0);
  }, []);
  const ecras = construirEcras(data, accent, rever, onFechar);
  const ultimo = ecras.length - 1;
  const ecra = ecras[Math.min(atual, ultimo)]!;

  const ir = (passo: 1 | -1) => {
    setDirecao(passo);
    setAtual((i) => Math.min(Math.max(i + passo, 0), ultimo));
  };

  return (
    <Dialog.Content
      asChild
      forceMount
      aria-describedby={undefined}
      onKeyDown={(evento) => {
        if (evento.key === "ArrowRight") ir(1);
        if (evento.key === "ArrowLeft") ir(-1);
      }}
    >
      <div className="fixed inset-0 z-50 flex items-center justify-center outline-none sm:p-6" style={{ perspective: 1600 }}>
        {/* salta do cartão: começa pequeno, inclinado e no sítio dele, e abre-se no centro */}
        <m.div
          initial={{ x: origem.x, y: origem.y, scale: 0.3, rotateX: 40, rotateY: -25, opacity: 0 }}
          animate={{ x: 0, y: 0, scale: 1, rotateX: 0, rotateY: 0, opacity: 1 }}
          exit={{ x: origem.x, y: origem.y, scale: 0.3, rotateX: -30, rotateY: 20, opacity: 0 }}
          transition={{ type: "spring", stiffness: 190, damping: 22 }}
          className="relative h-dvh w-full overflow-hidden bg-[#0b0c10] text-white shadow-2xl sm:h-[min(46rem,92vh)] sm:max-w-sm sm:rounded-[2rem]"
        >
          <Dialog.Title className="sr-only">O teu portefólio em revista</Dialog.Title>
          <Manchas cores={ecra.cores} />

          {/* barras de progresso: uma por ecrã; a do atual enche em DURACAO_ECRA_S e avança */}
          <div className="absolute inset-x-0 top-0 z-20 flex gap-1 px-4 pt-[max(1rem,env(safe-area-inset-top))]">
            {ecras.map((e, i) => (
              <div key={e.id} className="h-1 flex-1 overflow-hidden rounded-full bg-white/25">
                {/* já vistos, e o último (não avança sozinho: fica à espera de "Fechar") */}
                {(i < atual || (i === atual && i === ultimo)) && <div className="h-full w-full bg-white" />}
                {i === atual && i !== ultimo && (
                  <div
                    className="historia-progresso h-full bg-white"
                    style={{ animationDuration: `${DURACAO_ECRA_S}s`, animationPlayState: pausado ? "paused" : "running" }}
                    onAnimationEnd={() => ir(1)}
                  />
                )}
              </div>
            ))}
          </div>

          <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between px-4 pt-[calc(max(1rem,env(safe-area-inset-top))+0.75rem)]">
            <span className="text-xs font-semibold text-white/70">
              {atual + 1} / {ecras.length}
              {pausado && (
                <span className="ml-2 inline-flex items-center gap-1">
                  <Pause size={11} aria-hidden /> em pausa
                </span>
              )}
            </span>
            <Dialog.Close
              aria-label="Fechar"
              className="relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-white/15 backdrop-blur transition-colors hover:bg-white/25"
            >
              <X size={18} aria-hidden />
              <Ripple color="rgba(255,255,255,0.6)" />
            </Dialog.Close>
          </div>

          {/* tocar à esquerda recua, à direita avança; deslizar também; manter carregado pausa */}
          <div
            className="absolute inset-0 [transform-style:preserve-3d]"
            style={{ perspective: 1200 }}
            onPointerDown={() => {
              arrastou.current = false;
              setPausado(true);
            }}
            onPointerUp={() => setPausado(false)}
            onPointerCancel={() => setPausado(false)}
            onPointerLeave={() => setPausado(false)}
            onClick={(evento) => {
              if (arrastou.current || (evento.target as HTMLElement).closest("[data-sem-toque]")) return;
              const caixa = evento.currentTarget.getBoundingClientRect();
              ir(evento.clientX - caixa.left < caixa.width * 0.3 ? -1 : 1);
            }}
          >
            <AnimatePresence initial={false} custom={direcao}>
              <m.section
                key={ecra.id}
                custom={direcao}
                variants={cubo}
                initial="entra"
                animate="centro"
                exit="sai"
                transition={{ type: "spring", stiffness: 240, damping: 30 }}
                drag="x"
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.25}
                onDragStart={() => {
                  arrastou.current = true;
                }}
                onDragEnd={(_evento, info) => {
                  if (info.offset.x < -60) ir(1);
                  else if (info.offset.x > 60) ir(-1);
                }}
                className="absolute inset-0 flex [backface-visibility:hidden] items-center px-7 pt-20 pb-[max(2.5rem,env(safe-area-inset-bottom))]"
              >
                <m.div
                  initial="inicio"
                  animate="fim"
                  variants={{ fim: { transition: { staggerChildren: 0.09, delayChildren: 0.18 } } }}
                  className="flex w-full flex-col items-start gap-4"
                >
                  {ecra.conteudo}
                </m.div>
              </m.section>
            </AnimatePresence>
          </div>
        </m.div>
      </div>
    </Dialog.Content>
  );
}
