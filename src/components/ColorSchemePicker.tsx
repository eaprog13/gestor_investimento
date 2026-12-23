"use client";

import { addTransitionType, useState, useTransition } from "react";
import clsx from "clsx";
import { updateColorScheme, type ActionState } from "@/app/(app)/preferencias/actions";
import { useToast } from "@/components/feedback/Toaster";
import { COLOR_SCHEME_OPTIONS, type ColorSchemeId } from "@/lib/colorScheme";
import { Pressable } from "@/components/ui/pressable";

const idleState: ActionState = { status: "idle" };

/**
 * Sistema / Claro / Escuro como um controlo segmentado: o fundo da opção
 * escolhida desliza para a nova (colunas iguais, por isso basta deslocá-lo
 * N × 100%). Quando a mudança chega do servidor, a app inteira faz um
 * crossfade de cores em vez de trocar de repente (transição "tema", ver
 * globals.css).
 */
export function ColorSchemePicker({ current }: { current: ColorSchemeId }) {
  const [selected, setSelected] = useState<ColorSchemeId>(current);
  const [isPending, startTransition] = useTransition();
  const avisar = useToast();
  const indice = Math.max(
    0,
    COLOR_SCHEME_OPTIONS.findIndex((option) => option.id === selected),
  );

  function escolher(colorScheme: ColorSchemeId) {
    if (colorScheme === selected) return;
    setSelected(colorScheme);

    startTransition(async () => {
      addTransitionType("tema");
      const formData = new FormData();
      formData.set("colorScheme", colorScheme);
      const result = await updateColorScheme(idleState, formData);

      if (result.status !== "success") {
        setSelected(current);
        avisar({ message: result.message ?? "Não foi possível guardar.", tone: "error" });
      }
    });
  }

  return (
    <div
      className="relative grid w-full max-w-xs rounded-xl border border-border bg-surface-muted p-1"
      style={{ gridTemplateColumns: `repeat(${COLOR_SCHEME_OPTIONS.length}, minmax(0, 1fr))` }}
    >
      <span
        aria-hidden
        className="absolute inset-y-1 left-1 rounded-lg bg-surface shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
        style={{
          width: `calc((100% - 0.5rem) / ${COLOR_SCHEME_OPTIONS.length})`,
          transform: `translateX(${indice * 100}%)`,
        }}
      />
      {COLOR_SCHEME_OPTIONS.map((option) => {
        const active = option.id === selected;
        const Icon = option.icon;
        return (
          <Pressable
            key={option.id}
            type="button"
            aria-pressed={active}
            disabled={isPending && !active}
            onClick={() => escolher(option.id)}
            className={clsx(
              "relative flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
              active ? "text-foreground" : "text-foreground-muted hover:text-foreground",
            )}
          >
            <Icon size={14} />
            {option.label}
          </Pressable>
        );
      })}
    </div>
  );
}
