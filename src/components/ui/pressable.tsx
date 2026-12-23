"use client";

import Link from "next/link";
import * as m from "motion/react-m";
import type { ComponentProps, ReactNode } from "react";
import { Ripple } from "@/components/motion/Ripple";
import { cn } from "@/lib/utils";

/**
 * Resposta ao toque comum a toda a app (sobretudo no telemóvel, onde não há
 * hover): ao pressionar, o elemento encolhe ~3% e volta com uma mola
 * (Motion), e uma onda espalha-se a partir do dedo (Ripple).
 */
const TOQUE = { scale: 0.97 } as const;
export const MOLA = { type: "spring", stiffness: 600, damping: 32, mass: 0.6 } as const;
/** Subida ao passar o rato (só rato: o Motion não dispara hover em toque). */
const SUBIDA = { y: -2 } as const;

type ComOnda = {
  children?: ReactNode;
  /** Cartões: sobem 2px ao passar o rato (junta com a classe "cartao-vivo"). */
  lift?: boolean;
  /** Cor da onda (por omissão, a cor do texto do elemento). false = sem onda. */
  ripple?: string | false;
};

export function Pressable({
  className,
  children,
  ripple,
  lift = false,
  ...props
}: Omit<ComponentProps<typeof m.button>, "children"> & ComOnda) {
  return (
    <m.button
      whileTap={TOQUE}
      whileHover={lift ? SUBIDA : undefined}
      transition={MOLA}
      className={cn("relative", className)}
      {...props}
    >
      {children}
      {ripple !== false && <Ripple color={ripple} />}
    </m.button>
  );
}

const MotionLink = m.create(Link);

/** Como Pressable, mas é um link do Next (navegação no cliente, prefetch, transitionTypes). */
export function PressableLink({
  className,
  children,
  ripple,
  lift = false,
  ...props
}: Omit<ComponentProps<typeof MotionLink>, "children"> & ComOnda) {
  return (
    <MotionLink
      whileTap={TOQUE}
      whileHover={lift ? SUBIDA : undefined}
      transition={MOLA}
      className={cn("relative", className)}
      {...props}
    >
      {children}
      {ripple !== false && <Ripple color={ripple} />}
    </MotionLink>
  );
}
