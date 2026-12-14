"use client";

import { useFormStatus } from "react-dom";
import { Trash2 } from "lucide-react";

/**
 * Desativado enquanto a ação corre: antes, um segundo clique (ou um duplo
 * clique) mandava outro pedido de apagar a meio do primeiro — e, sem
 * nenhuma mudança visível, parecia que o botão não tinha respondido.
 */
function BotaoApagar({ label, compact }: { label: string; compact: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      // No modo compacto o botão é só o ícone: sem isto, um leitor de ecrã
      // anunciava apenas "botão", sem dizer o que faz.
      aria-label={label || "Apagar"}
      title={label ? undefined : "Apagar"}
      className={`disabled:opacity-50 ${
        compact
          ? "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[var(--delta-bad)] hover:bg-[var(--delta-bad)]/10"
          : "inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] px-3 py-1.5 text-sm text-[var(--delta-bad)] hover:bg-[var(--delta-bad)]/10"
      }`}
    >
      <Trash2 size={compact ? 12 : 14} aria-hidden className={pending ? "animate-pulse" : undefined} />
      {label}
    </button>
  );
}

export function ConfirmDeleteButton({
  action,
  confirmMessage = "Tens a certeza? Esta ação não pode ser desfeita.",
  label = "Apagar",
  compact = false,
}: {
  action: () => Promise<void>;
  confirmMessage?: string;
  label?: string;
  compact?: boolean;
}) {
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm(confirmMessage)) e.preventDefault();
      }}
    >
      <BotaoApagar label={label} compact={compact} />
    </form>
  );
}
