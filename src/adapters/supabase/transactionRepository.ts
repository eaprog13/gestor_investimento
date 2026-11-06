import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  RepositorioTransacao,
  TransactionFilters,
  NewTransaction,
  Paginacao,
  PaginaTransacoes,
} from "@/core/ports/repositories";
import type { Transaction, TransactionWithAsset } from "@/core/types";
import { paraTransacao, type LinhaTransacao } from "@/adapters/supabase/transactionRow";

type LinhaAssetResumo = { id: string; name: string; category: string; currency: string };
type LinhaTransacaoComAtivo = LinhaTransacao & { asset: LinhaAssetResumo };

function paraTransacaoComAtivo(linha: LinhaTransacaoComAtivo): TransactionWithAsset {
  return { ...paraTransacao(linha), asset: linha.asset };
}

const SELECT_COM_ATIVO = "*, asset:assets(id, name, category, currency)";

/**
 * Num padrão LIKE, "%" e "_" são coringas e "\" é o carácter de escape —
 * sem isto, pesquisar "50%" ou "taxa_x" nas notas apanhava linhas que não
 * contêm esse texto. Escapados, contam como texto literal.
 */
function escaparPadraoLike(texto: string): string {
  return texto.replace(/[\\%_]/g, "\\$&");
}

/** Erro do PostgREST para um "range" que começa depois da última linha. */
const ERRO_FORA_DO_INTERVALO = "PGRST103";

export class RepositorioTransacaoSupabase implements RepositorioTransacao {
  constructor(private readonly bd: SupabaseClient) {}

  /** Os mesmos filtros para a página e para a contagem — nunca divergem. */
  private filtrada(colunas: string, opcoes: { count: "exact"; head?: boolean }, filtros: TransactionFilters) {
    let query = this.bd.from("transactions").select(colunas, opcoes);
    if (filtros.assetId) query = query.eq("asset_id", filtros.assetId);
    if (filtros.type) query = query.eq("type", filtros.type);
    if (filtros.from) query = query.gte("date", new Date(filtros.from).toISOString());
    if (filtros.to) query = query.lte("date", new Date(filtros.to).toISOString());
    if (filtros.q) query = query.ilike("notes", `%${escaparPadraoLike(filtros.q)}%`);
    return query;
  }

  async listar(filtros: TransactionFilters, paginacao: Paginacao): Promise<PaginaTransacoes> {
    const inicio = (paginacao.pagina - 1) * paginacao.porPagina;

    // "id" como desempate: muitas transações partilham a mesma data
    // (00:00 do dia), e sem uma ordem total o Postgres pode devolver os
    // empates por ordem diferente em cada pedido — uma linha aparecia em
    // duas páginas e outra em nenhuma.
    const query = this.filtrada(SELECT_COM_ATIVO, { count: "exact" }, filtros)
      .order("date", { ascending: false })
      .order("id", { ascending: false })
      .range(inicio, inicio + paginacao.porPagina - 1);

    const { data, error, count } = await query;

    // Página para lá da última (ex.: "?page=9" depois de filtrar): o
    // PostgREST recusa em vez de devolver vazio. Devolve-se só o total,
    // para quem chama poder saltar para a última página que existe.
    if (error?.code === ERRO_FORA_DO_INTERVALO) {
      return { itens: [], total: await this.contar(filtros) };
    }
    if (error) throw new Error(`[transactions.listar] ${error.message}`);
    return {
      // "unknown" primeiro: com as colunas passadas como string (não
      // literal), o supabase-js não consegue inferir o tipo das linhas.
      itens: (data ?? []).map((linha) => paraTransacaoComAtivo(linha as unknown as LinhaTransacaoComAtivo)),
      total: count ?? 0,
    };
  }

  private async contar(filtros: TransactionFilters): Promise<number> {
    const { count, error } = await this.filtrada("id", { count: "exact", head: true }, filtros);
    if (error) throw new Error(`[transactions.contar] ${error.message}`);
    return count ?? 0;
  }

  async obterPorId(id: string): Promise<TransactionWithAsset | null> {
    const { data, error } = await this.bd.from("transactions").select(SELECT_COM_ATIVO).eq("id", id).maybeSingle();
    if (error) throw new Error(`[transactions.obterPorId] ${error.message}`);
    return data ? paraTransacaoComAtivo(data as LinhaTransacaoComAtivo) : null;
  }

  async recentes(limit: number): Promise<TransactionWithAsset[]> {
    const { data, error } = await this.bd
      .from("transactions")
      .select(SELECT_COM_ATIVO)
      .order("date", { ascending: false })
      .limit(limit);
    if (error) throw new Error(`[transactions.recentes] ${error.message}`);
    return (data ?? []).map((linha) => paraTransacaoComAtivo(linha as LinhaTransacaoComAtivo));
  }

  async criar(dados: NewTransaction): Promise<Transaction> {
    const { data, error } = await this.bd
      .from("transactions")
      .insert({
        asset_id: dados.assetId,
        type: dados.type,
        date: dados.date.toISOString(),
        quantity: dados.quantity,
        unit_price: dados.unitPrice,
        amount: dados.amount,
        notes: dados.notes ?? null,
      })
      .select("*")
      .single();
    if (error || !data) throw new Error(`[transactions.criar] ${error?.message}`);
    return paraTransacao(data);
  }

  async atualizar(id: string, dados: NewTransaction): Promise<Transaction> {
    const { data, error } = await this.bd
      .from("transactions")
      .update({
        asset_id: dados.assetId,
        type: dados.type,
        date: dados.date.toISOString(),
        quantity: dados.quantity,
        unit_price: dados.unitPrice,
        amount: dados.amount,
        notes: dados.notes ?? null,
      })
      .eq("id", id)
      .select("*")
      .single();
    if (error || !data) throw new Error(`[transactions.atualizar] ${error?.message}`);
    return paraTransacao(data);
  }

  async remover(id: string): Promise<void> {
    const { error } = await this.bd.from("transactions").delete().eq("id", id);
    if (error) throw new Error(`[transactions.remover] ${error.message}`);
  }
}
