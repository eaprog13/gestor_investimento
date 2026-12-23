import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { getTransactions, getAssetOptions } from "@/lib/data";
import { formatCurrency, formatDate, formatTransactionType } from "@/lib/format";
import { TX_META } from "@/lib/calculations";
import { TRANSACTION_TYPES, type TransactionType } from "@/core/types";

export const dynamic = "force-dynamic";

type SearchParams = {
  assetId?: string;
  type?: string;
  from?: string;
  to?: string;
  q?: string;
  page?: string;
};

const FILTROS = ["assetId", "type", "from", "to", "q"] as const;
const PARAMETROS = [...FILTROS, "page"] as const;

/**
 * Um parâmetro repetido no URL (?q=a&q=b) chega como array, não string —
 * o tipo não o diz, e um ".trim()" mais abaixo rebentava a página. Fica
 * só o primeiro valor de cada um.
 */
function normalizar(bruto: Record<string, string | string[] | undefined>): SearchParams {
  const params: SearchParams = {};
  for (const chave of PARAMETROS) {
    const valor = bruto[chave];
    const texto = Array.isArray(valor) ? valor[0] : valor;
    if (texto) params[chave] = texto;
  }
  return params;
}

/** URL de uma página do livro-razão, mantendo os filtros atuais. */
function urlPagina(params: SearchParams, pagina: number): string {
  const query = new URLSearchParams();
  for (const chave of FILTROS) {
    const valor = params[chave];
    if (valor) query.set(chave, valor);
  }
  if (pagina > 1) query.set("page", String(pagina));
  const texto = query.toString();
  return texto ? `/transactions?${texto}` : "/transactions";
}

function tipoValido(valor: string | undefined): TransactionType | undefined {
  return TRANSACTION_TYPES.find((tipo) => tipo === valor);
}

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = normalizar(await searchParams);
  const paginaPedida = Number.parseInt(params.page ?? "1", 10);
  const [resultado, assetOptions] = await Promise.all([
    getTransactions(
      {
        assetId: params.assetId,
        type: tipoValido(params.type),
        from: params.from,
        to: params.to,
        q: params.q,
      },
      Number.isNaN(paginaPedida) ? 1 : paginaPedida
    ),
    getAssetOptions(),
  ]);
  const { itens: transactions, total: totalMovimentos, pagina, totalPaginas } = resultado;

  // Página para lá da última (link antigo, ou filtros que encolheram a
  // lista): salta para a última que existe, em vez de uma tabela vazia.
  if (pagina > totalPaginas) redirect(urlPagina(params, totalPaginas));

  // Entradas e saídas à parte: somar tudo misturava compras com vendas e
  // dividendos. Por moeda, porque não há câmbio.
  const somas = new Map<string, { investido: number; recebido: number }>();
  for (const tx of transactions) {
    const soma = somas.get(tx.asset.currency) ?? { investido: 0, recebido: 0 };
    if (TX_META[tx.type].costBasis === 1) soma.investido += tx.amount;
    else soma.recebido += tx.amount;
    somas.set(tx.asset.currency, soma);
  }
  const temFiltros = FILTROS.some((chave) => Boolean(params[chave]));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-[var(--text-primary)]">Livro-razão</h1>
        <Link
          href="/transactions/new"
          className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 py-2 text-sm font-medium text-[var(--accent-foreground)] hover:opacity-90"
        >
          <Plus size={16} aria-hidden />
          Novo movimento
        </Link>
      </div>

      <form
        method="GET"
        className="flex flex-wrap items-end gap-3 animate-entrada rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4"
      >
        <div className="flex flex-col gap-1">
          <label htmlFor="f-asset" className="text-xs text-[var(--text-muted)]">
            Ativo
          </label>
          <select
            id="f-asset"
            name="assetId"
            defaultValue={params.assetId ?? ""}
            className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1.5 text-sm"
          >
            <option value="">Todos</option>
            {assetOptions.map((asset) => (
              <option key={asset.id} value={asset.id}>
                {asset.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="f-type" className="text-xs text-[var(--text-muted)]">
            Tipo
          </label>
          <select
            id="f-type"
            name="type"
            defaultValue={params.type ?? ""}
            className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1.5 text-sm"
          >
            <option value="">Todos</option>
            {TRANSACTION_TYPES.map((type) => (
              <option key={type} value={type}>
                {formatTransactionType(type)}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="f-from" className="text-xs text-[var(--text-muted)]">
            De
          </label>
          <input
            id="f-from"
            type="date"
            name="from"
            defaultValue={params.from ?? ""}
            className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1.5 text-sm"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="f-to" className="text-xs text-[var(--text-muted)]">
            Até
          </label>
          <input
            id="f-to"
            type="date"
            name="to"
            defaultValue={params.to ?? ""}
            className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1.5 text-sm"
          />
        </div>
        <div className="flex flex-1 flex-col gap-1">
          <label htmlFor="f-q" className="text-xs text-[var(--text-muted)]">
            Notas contêm
          </label>
          <input
            id="f-q"
            type="text"
            name="q"
            defaultValue={params.q ?? ""}
            className="w-full rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1.5 text-sm"
          />
        </div>
        <button
          type="submit"
          className="rounded-md border border-[var(--border)] px-3.5 py-1.5 text-sm text-[var(--text-secondary)] hover:bg-[var(--background)]"
        >
          Filtrar
        </button>
        {temFiltros ? (
          <Link href="/transactions" className="text-sm text-[var(--accent)] hover:underline">
            Limpar
          </Link>
        ) : null}
      </form>

      <div className="overflow-x-auto animate-entrada rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[var(--border)] text-left text-[var(--text-muted)]">
              <th className="px-4 py-2.5 font-normal">Data</th>
              <th className="px-4 py-2.5 font-normal">Ativo</th>
              <th className="px-4 py-2.5 font-normal">Tipo</th>
              <th className="px-4 py-2.5 text-right font-normal">Valor</th>
              <th className="px-4 py-2.5 font-normal">Notas</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {transactions.map((tx) => (
              <tr key={tx.id} className="border-b border-[var(--border)] transition-colors last:border-0 hover:bg-[var(--surface-hover)]">
                <td className="px-4 py-2.5 whitespace-nowrap text-[var(--text-secondary)]">{formatDate(tx.date)}</td>
                <td className="px-4 py-2.5">
                  <Link href={`/assets/${tx.asset.id}`} className="text-[var(--text-primary)] hover:underline">
                    {tx.asset.name}
                  </Link>
                </td>
                <td className="px-4 py-2.5 text-[var(--text-secondary)]">{formatTransactionType(tx.type)}</td>
                <td className="px-4 py-2.5 text-right text-[var(--text-primary)]">
                  {formatCurrency(tx.amount, tx.asset.currency)}
                </td>
                <td className="px-4 py-2.5 text-[var(--text-secondary)]">{tx.notes ?? ""}</td>
              </tr>
            ))}
            {transactions.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-[var(--text-muted)]">
                  Nenhum movimento encontrado.
                </td>
              </tr>
            ) : null}
          </tbody>
          {transactions.length > 0 ? (
            <tfoot>
              <tr className="border-t border-[var(--border)] font-medium text-[var(--text-primary)]">
                {/* Com várias páginas, o total é só o desta página: somar
                    todos os filtrados exigiria trazer todas as linhas (e o
                    Supabase corta as respostas nas 1000). */}
                <td colSpan={3} className="px-4 py-2.5 text-right">
                  {totalPaginas > 1
                    ? `Total desta página (${transactions.length} de ${totalMovimentos})`
                    : `Total (${transactions.length})`}
                </td>
                <td colSpan={2} className="px-4 py-2.5 text-right tabular-nums">
                  {[...somas].map(([moeda, soma]) => (
                    <span key={moeda} className="block whitespace-nowrap">
                      Investido {formatCurrency(soma.investido, moeda)} · Recebido {formatCurrency(soma.recebido, moeda)}
                    </span>
                  ))}
                </td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>

      {totalPaginas > 1 ? (
        <nav aria-label="Paginação do livro-razão" className="flex items-center justify-between gap-3 text-sm">
          {pagina > 1 ? (
            <Link
              href={urlPagina(params, pagina - 1)}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-3 py-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]"
            >
              <ChevronLeft size={16} aria-hidden />
              Anterior
            </Link>
          ) : (
            <span />
          )}
          <span className="text-[var(--text-muted)] tabular-nums">
            Página {pagina} de {totalPaginas}
          </span>
          {pagina < totalPaginas ? (
            <Link
              href={urlPagina(params, pagina + 1)}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-3 py-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]"
            >
              Seguinte
              <ChevronRight size={16} aria-hidden />
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
