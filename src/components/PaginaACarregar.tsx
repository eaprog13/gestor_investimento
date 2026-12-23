import { ViewTransition } from "react";

/**
 * Esqueleto mostrado enquanto uma página da app carrega (ver os
 * loading.tsx em src/app/(app)/). Sem ele, o Next ficava à espera da
 * resposta COMPLETA do servidor antes de mudar de página — o dashboard e os
 * ativos esperam pelas cotações ao vivo, e um clique no menu parecia não
 * fazer nada durante segundos.
 *
 * Quando o conteúdo chega, desvanece (".esqueleto-sai" em globals.css).
 */
export function PaginaACarregar() {
  return (
    <ViewTransition exit="esqueleto-sai" default="none">
      <div role="status" aria-live="polite" className="flex flex-col gap-6">
        <span className="sr-only">A carregar…</span>
        <div className="esqueleto h-6 w-40 rounded-lg" aria-hidden />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3" aria-hidden>
          {[0, 1, 2].map((i) => (
            <div key={i} className="esqueleto h-24 rounded-2xl" />
          ))}
        </div>
        <div className="esqueleto h-72 rounded-2xl" aria-hidden />
      </div>
    </ViewTransition>
  );
}
