"use client";

import { useEffect, useRef } from "react";

/**
 * "Onda" do toque: uma mancha circular que se espalha a partir do ponto onde
 * o dedo (ou o rato) carregou, e desvanece. Basta pô-la dentro de qualquer
 * elemento com "position: relative" — ouve o pointerdown do pai.
 *
 * As ondas são criadas diretamente no DOM (sem estado do React): um toque
 * não provoca nenhuma renderização. Estilo em globals.css (".onda"). Quem
 * pede menos movimento não as vê.
 */
export function Ripple({ color }: { color?: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const camada = ref.current;
    const alvo = camada?.parentElement;
    if (!camada || !alvo) return;

    const aoPressionar = (evento: PointerEvent) => {
      if (evento.button !== 0) return;
      if (alvo instanceof HTMLButtonElement && alvo.disabled) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

      const caixa = alvo.getBoundingClientRect();
      const x = evento.clientX - caixa.left;
      const y = evento.clientY - caixa.top;
      // raio até ao canto mais distante: a onda cobre o elemento todo
      const raio = Math.hypot(Math.max(x, caixa.width - x), Math.max(y, caixa.height - y));

      const onda = document.createElement("span");
      onda.className = "onda";
      onda.style.left = `${x}px`;
      onda.style.top = `${y}px`;
      onda.style.width = onda.style.height = `${raio * 2}px`;
      if (color) onda.style.background = color;
      camada.appendChild(onda);
      onda.addEventListener("animationend", () => onda.remove(), { once: true });
    };

    alvo.addEventListener("pointerdown", aoPressionar);
    return () => alvo.removeEventListener("pointerdown", aoPressionar);
  }, [color]);

  return <span ref={ref} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]" />;
}
