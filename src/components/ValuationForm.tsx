"use client";

import { useActionState, useEffect } from "react";
import { useFormStatus } from "react-dom";
import { useToast } from "@/components/feedback/Toaster";
import { Pressable } from "@/components/ui/pressable";
import type { ActionState } from "@/app/(app)/assets/actions";
import { toDateInputValue } from "@/lib/format";

const initialState: ActionState = { status: "idle" };

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Pressable
      type="submit"
      disabled={pending}
      className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-foreground)] transition-opacity hover:opacity-90 disabled:opacity-60"
    >
      {pending ? "A guardar…" : "Adicionar valorização"}
    </Pressable>
  );
}

export function ValuationForm({
  action,
  fixedAssetId,
}: {
  action: (prevState: ActionState, formData: FormData) => Promise<ActionState>;
  fixedAssetId: string;
}) {
  const [state, formAction] = useActionState(action, initialState);
  const avisar = useToast();

  // cada envio devolve um objeto novo: dois seguidos dão dois avisos
  useEffect(() => {
    if (state.status === "success") avisar({ message: "Valorização guardada." });
  }, [state, avisar]);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="assetId" value={fixedAssetId} />

      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="v-date" className="text-sm font-medium text-[var(--text-primary)]">
            Data
          </label>
          <input
            id="v-date"
            name="date"
            type="date"
            required
            defaultValue={toDateInputValue()}
            className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="v-value" className="text-sm font-medium text-[var(--text-primary)]">
            Valor atual
          </label>
          <input
            id="v-value"
            name="value"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            required
            className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
          />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="v-notes" className="text-sm font-medium text-[var(--text-primary)]">
          Notas <span className="font-normal text-[var(--text-muted)]">(opcional)</span>
        </label>
        <input
          id="v-notes"
          name="notes"
          className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
        />
      </div>

      {state.status === "error" ? (
        <p role="alert" className="text-sm font-medium text-[var(--delta-bad)]">
          {state.message}
        </p>
      ) : null}

      <div>
        <SubmitButton />
      </div>
    </form>
  );
}
