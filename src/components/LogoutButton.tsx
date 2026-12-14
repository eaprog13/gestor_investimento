"use client";

import { useFormStatus } from "react-dom";
import { LogOut } from "lucide-react";
import { logout } from "@/app/actions";

/** Desativado enquanto a sessão fecha — sem isto, o clique não dava sinal nenhum até chegar ao login. */
function BotaoSair() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm text-[var(--text-secondary)] transition-all duration-200 ease-out hover:bg-[var(--surface)] hover:text-[var(--text-primary)] active:scale-95 disabled:opacity-60"
    >
      <LogOut size={16} aria-hidden />
      {pending ? "A sair…" : "Sair"}
    </button>
  );
}

export function LogoutButton() {
  return (
    <form action={logout}>
      <BotaoSair />
    </form>
  );
}
