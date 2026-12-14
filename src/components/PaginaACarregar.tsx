/**
 * Esqueleto mostrado enquanto uma página da app carrega (ver os
 * loading.tsx em src/app/(app)/). Sem ele, todas as páginas da app são
 * dinâmicas e o Next ficava à espera da resposta COMPLETA do servidor antes
 * de mudar de página — o dashboard e os ativos esperam pelas cotações ao
 * vivo, por isso um clique na navbar parecia não fazer nada durante
 * segundos, e um segundo clique recomeçava a espera do zero.
 *
 * Só blocos com "animate-pulse" (opacity): leve, sem dados, e
 * pré-carregado pelo <Link> — a mudança de página passa a ser imediata.
 */
export function PaginaACarregar() {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-6">
      <span className="sr-only">A carregar…</span>
      <div className="h-6 w-40 animate-pulse rounded-md bg-[var(--border)]" aria-hidden />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3" aria-hidden>
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl border border-[var(--border)] bg-[var(--surface)]" />
        ))}
      </div>
      <div className="h-72 animate-pulse rounded-xl border border-[var(--border)] bg-[var(--surface)]" aria-hidden />
    </div>
  );
}
