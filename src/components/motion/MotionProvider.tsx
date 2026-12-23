"use client";

import type { ReactNode } from "react";
import { LazyMotion, MotionConfig } from "motion/react";

const carregarFuncionalidades = () => import("./features").then((modulo) => modulo.default);

/**
 * Motion em modo leve: os componentes "m.*" só trazem o essencial e as
 * funcionalidades (gestos, layout) chegam num pedaço à parte, depois do
 * primeiro ecrã — o JavaScript inicial quase não cresce. "strict": impede
 * que alguém use o "motion.*" completo por engano (rebentava em dev).
 *
 * reducedMotion="user": quem pede menos movimento ao sistema operativo não
 * vê molas nem deslizes (o Motion passa a mudar os valores sem animar).
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={carregarFuncionalidades} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
