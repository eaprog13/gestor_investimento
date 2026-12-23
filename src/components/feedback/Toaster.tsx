"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { CircleAlert, CircleCheck, Undo2, X } from "lucide-react";
import clsx from "clsx";

/**
 * Avisos curtos no fundo do ecrã ("Movimento guardado").
 * Um de cada vez — um aviso novo substitui o anterior — para nunca se
 * empilharem por cima do conteúdo. Um só sítio para todos: antes cada
 * formulário tinha o seu, com estilos e durações diferentes.
 *
 * A região "aria-live" existe sempre (vazia quando não há aviso): os
 * leitores de ecrã só anunciam mudanças numa região que já lá estava.
 */

type Aviso = {
  message: string;
  tone?: "success" | "error";
  action?: { label: string; onClick: () => void };
};

type AvisoAtivo = Aviso & { id: number; duracao: number };

const DURACAO_MS = 5000;
const DURACAO_COM_ACAO_MS = 6500; // mais tempo quando há "Anular" para carregar

const ToastContext = createContext<(aviso: Aviso) => void>(() => {});

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [aviso, setAviso] = useState<AvisoAtivo | null>(null);
  const [aSair, setASair] = useState(false);
  const temporizadores = useRef<ReturnType<typeof setTimeout>[]>([]);

  const limparTemporizadores = useCallback(() => {
    temporizadores.current.forEach(clearTimeout);
    temporizadores.current = [];
  }, []);

  const fechar = useCallback(() => {
    limparTemporizadores();
    setASair(true);
    temporizadores.current.push(setTimeout(() => setAviso(null), 180));
  }, [limparTemporizadores]);

  const mostrar = useCallback(
    (novo: Aviso) => {
      limparTemporizadores();
      const duracao = novo.action ? DURACAO_COM_ACAO_MS : DURACAO_MS;
      setASair(false);
      setAviso({ ...novo, id: Date.now(), duracao });
      temporizadores.current.push(setTimeout(fechar, duracao));
    },
    [fechar, limparTemporizadores],
  );

  useEffect(() => limparTemporizadores, [limparTemporizadores]);

  const Icone = aviso?.tone === "error" ? CircleAlert : CircleCheck;

  return (
    <ToastContext.Provider value={mostrar}>
      {children}
      <div
        role="status"
        aria-live="polite"
        // no telemóvel fica acima da barra de baixo (Nav), sem tapar o "+"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-50 flex justify-center px-4 md:bottom-0 md:pb-4"
      >
        {aviso && (
          <div
            key={aviso.id}
            className={clsx(
              "pointer-events-auto relative flex w-full max-w-sm items-center gap-3 overflow-hidden rounded-2xl bg-foreground py-3 pl-4 pr-2 text-sm text-background shadow-xl shadow-black/20",
              aSair ? "animate-toast-saida" : "animate-toast",
            )}
          >
            <Icone
              size={18}
              aria-hidden
              className={clsx("shrink-0", aviso.tone === "error" ? "text-danger" : "text-accent")}
            />
            <p className="min-w-0 flex-1 leading-snug">{aviso.message}</p>
            {aviso.action && (
              <button
                type="button"
                onClick={() => {
                  aviso.action?.onClick();
                  fechar();
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-background/15 px-2.5 py-1.5 font-semibold transition-colors hover:bg-background/25 active:scale-95"
              >
                <Undo2 size={14} aria-hidden />
                {aviso.action.label}
              </button>
            )}
            <button
              type="button"
              onClick={fechar}
              aria-label="Fechar aviso"
              className="shrink-0 rounded-lg p-1.5 opacity-60 transition-opacity hover:opacity-100"
            >
              <X size={16} />
            </button>
            <span
              aria-hidden
              className="toast-tempo absolute inset-x-0 bottom-0 h-0.5 bg-accent/70"
              style={{ animationDuration: `${aviso.duracao}ms` }}
            />
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
