"use client";

import type { PointerEvent, ReactNode } from "react";
import { useMotionTemplate, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import * as m from "motion/react-m";
import { cn } from "@/lib/utils";

const MOLA_INCLINACAO = { stiffness: 220, damping: 20 } as const;

/**
 * Inclinação 3D a seguir o rato: devolve os estilos do elemento e do
 * brilho. Só com rato (num ecrã tátil a inclinação ficava presa depois do
 * toque) e nunca para quem pede menos movimento — o MotionConfig só trava
 * animações, não valores ligados diretamente ao rato.
 */
export function useInclinacao(graus: number, brilhoMaximo: string) {
  const parado = useReducedMotion();
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const rotateY = useSpring(useTransform(px, [-0.5, 0.5], [-graus, graus]), MOLA_INCLINACAO);
  const rotateX = useSpring(useTransform(py, [-0.5, 0.5], [graus, -graus]), MOLA_INCLINACAO);
  const x = useTransform(px, [-0.5, 0.5], ["0%", "100%"]);
  const y = useTransform(py, [-0.5, 0.5], ["0%", "100%"]);
  const background = useMotionTemplate`radial-gradient(circle at ${x} ${y}, ${brilhoMaximo}, transparent 60%)`;

  return {
    estilo: { rotateX, rotateY, transformPerspective: 900 },
    brilho: { background },
    eventos: {
      onPointerMove: (evento: PointerEvent<HTMLElement>) => {
        if (parado || evento.pointerType !== "mouse") return;
        const caixa = evento.currentTarget.getBoundingClientRect();
        px.set((evento.clientX - caixa.left) / caixa.width - 0.5);
        py.set((evento.clientY - caixa.top) / caixa.height - 0.5);
      },
      onPointerLeave: () => {
        px.set(0);
        py.set(0);
      },
    },
  };
}

/** Cartão que se inclina ligeiramente e apanha luz onde está o rato. */
export function TiltCard({ children, className }: { children: ReactNode; className?: string }) {
  const { estilo, brilho, eventos } = useInclinacao(4, "color-mix(in oklch, var(--accent) 14%, transparent)");
  return (
    <m.div {...eventos} style={estilo} className={cn("group/tilt relative h-full", className)}>
      <m.span
        aria-hidden
        style={brilho}
        className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity duration-300 group-hover/tilt:opacity-100"
      />
      {children}
    </m.div>
  );
}
