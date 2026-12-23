"use client";

import { addTransitionType, useState, useTransition } from "react";
import { Check } from "lucide-react";
import clsx from "clsx";
import { updateTheme, type ActionState } from "@/app/(app)/preferencias/actions";
import { useToast } from "@/components/feedback/Toaster";
import { THEME_OPTIONS, type ThemeId } from "@/lib/theme";

const idleState: ActionState = { status: "idle" };

export function ThemePicker({ current }: { current: ThemeId }) {
  const [selected, setSelected] = useState<ThemeId>(current);
  const [isPending, startTransition] = useTransition();
  const avisar = useToast();

  function escolher(theme: ThemeId) {
    if (theme === selected) return;
    setSelected(theme);

    startTransition(async () => {
      // a cor nova chega do servidor: crossfade da app inteira (globals.css, "tema")
      addTransitionType("tema");
      const formData = new FormData();
      formData.set("theme", theme);
      const result = await updateTheme(idleState, formData);

      if (result.status !== "success") {
        setSelected(current);
        avisar({ message: result.message ?? "Não foi possível guardar.", tone: "error" });
      }
    });
  }

  return (
    <div className="flex flex-wrap gap-3">
        {THEME_OPTIONS.map((option) => {
          const active = option.id === selected;
          return (
            <button
              key={option.id}
              type="button"
              title={option.label}
              aria-label={option.label}
              aria-pressed={active}
              disabled={isPending && !active}
              onClick={() => escolher(option.id)}
              style={{ backgroundColor: option.light }}
              className={clsx(
                "flex h-10 w-10 items-center justify-center rounded-full ring-offset-2 ring-offset-surface transition-all duration-200 hover:scale-110 active:scale-95",
                active && "scale-110 ring-2 ring-foreground/30",
              )}
            >
              {active && <Check key={option.id} size={16} className="animate-selo text-white" />}
            </button>
          );
        })}
    </div>
  );
}
