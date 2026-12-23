"use client";

import { useLayoutEffect, useRef } from "react";
import { formatCurrency, formatPercent } from "@/lib/format";

export type FormatoNumero = "moeda" | "percentagem" | "inteiro";

const DURACAO_MS = 650;

function formatar(valor: number, formato: FormatoNumero, moeda: string, comSinal: boolean) {
  const texto =
    formato === "moeda" ? formatCurrency(valor, moeda) : formato === "percentagem" ? formatPercent(valor) : String(Math.round(valor));
  return comSinal && valor > 0 ? `+${texto}` : texto;
}

/** Desacelera no fim — o número "assenta" no valor final. */
function easeOutCubic(t: number) {
  return 1 - (1 - t) ** 3;
}

/** Muda o PRÓPRIO nó de texto que o React criou — trocar o textContent
 * substituía-o por outro, e as renderizações seguintes do React passavam a
 * escrever num nó que já não está no ecrã. */
function escrever(elemento: HTMLElement, texto: string) {
  const no = elemento.firstChild;
  if (no && no.nodeType === Node.TEXT_NODE) no.nodeValue = texto;
  else elemento.textContent = texto;
}

/**
 * Um total que, quando muda, conta do valor antigo até ao novo em vez de
 * saltar. Na primeira renderização mostra logo o valor certo (vem do
 * servidor, sem piscar a partir de zero), a não ser que se peça `from`.
 *
 * Escreve diretamente no texto do elemento em cada frame (sem re-render do
 * React a 60 fps). Quem pede menos movimento vê o valor novo de imediato.
 */
export function AnimatedNumber({
  value,
  format = "moeda",
  currency = "EUR",
  signed = false,
  from,
  className,
}: {
  value: number;
  /** "percentagem" recebe uma fração (0.05 = 5%), como formatPercent. */
  format?: FormatoNumero;
  currency?: string;
  /** Mostra o "+" nos positivos. */
  signed?: boolean;
  /** Ao aparecer, conta a partir deste valor — para ecrãs que entram já no browser (a revista). */
  from?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const anterior = useRef(from ?? value);

  // useLayoutEffect: corre antes de o browser pintar — com useEffect via-se
  // um frame do valor final antes de a contagem começar.
  useLayoutEffect(() => {
    const elemento = ref.current;
    const de = anterior.current;
    if (!elemento || de === value) return;

    const mostrar = (valor: number) => escrever(elemento, formatar(valor, format, currency, signed));
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      anterior.current = value;
      mostrar(value);
      return;
    }

    mostrar(de);
    let frame = 0;
    const inicio = performance.now();
    const passo = (agora: number) => {
      const t = Math.min((agora - inicio) / DURACAO_MS, 1);
      mostrar(de + (value - de) * easeOutCubic(t));
      if (t < 1) frame = requestAnimationFrame(passo);
      // só no fim: em desenvolvimento o React corre os efeitos duas vezes, e
      // marcar logo à partida fazia a segunda saltar a contagem
      else anterior.current = value;
    };
    frame = requestAnimationFrame(passo);
    return () => {
      cancelAnimationFrame(frame);
      mostrar(value);
    };
  }, [value, format, currency, signed]);

  return (
    <span ref={ref} className={className}>
      {formatar(value, format, currency, signed)}
    </span>
  );
}
