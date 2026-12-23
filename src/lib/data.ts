import "server-only";

import { cache } from "react";
import { obterContentor } from "@/composition/container";
import type { PriceProvider, TransactionType } from "@/core/types";
import {
  computeAssetFinancials,
  computeAssetPerformance,
  computeAllocation,
  computeConcentration,
  computeDrawdown,
  computePortfolioTimeSeries,
  computePortfolioTotals,
  computeRealGain,
  computeReserves,
  computeTrailingIncome,
  computeTrendContext,
  computeXirr,
  computeYtd,
  marketValue,
  netQuantity,
  type AssetLedger,
  type RealGain,
  type TimeSeriesPoint,
  TX_META,
  type TxLite,
} from "@/lib/calculations";
import { getSession } from "@/lib/auth/session";
import { formatTrendContext } from "@/lib/format";
import {
  calcularPoderDeCompra,
  estimarErosaoPeriodica,
  indiceMedioInvestido,
  indiceNaData,
  taxaAnualAtual,
  type PeriodoInflacao,
  type PoderDeCompra,
} from "@/lib/inflation";

function toLedger(
  asset: {
    id: string;
    name: string;
    category: string;
    currency: string;
    transactions: { type: TransactionType; date: Date; amount: number; quantity: number | null }[];
    valuations: { date: Date; value: number }[];
  },
  livePrice: number | null = null
): AssetLedger {
  return {
    id: asset.id,
    name: asset.name,
    category: asset.category,
    currency: asset.currency,
    transactions: asset.transactions,
    snapshots: asset.valuations,
    livePrice,
  };
}

// ── Deduplicação por pedido (React.cache) ──────────────────────────────
// O dashboard chama getDashboardData e getPoderDeCompra no mesmo render, e
// cada um lia a lista completa de ativos (com TODAS as transações e
// valorizações embutidas — a query mais pesada da app) e pedia de novo a
// cotação de cada ativo. A cotação em si vinha da cache de 24h do fetch,
// mas o limitador de rajada (httpQuoteProvider.ts) espera 1.5–2.2s ANTES
// do fetch, por isso cada ativo com cotação somava esse atraso duas vezes.
// React.cache partilha o resultado dentro do mesmo pedido e só dentro dele
// (pedidos diferentes nunca partilham dados — ver "Reusing data with
// React.cache" em node_modules/next/dist/docs/01-app/01-getting-started/06-fetching-data.md).
const listarAtivosDoPedido = cache((incluirArquivados: boolean) =>
  obterContentor().ativos.listar({ incluirArquivados })
);

const obterPrecoDoPedido = cache((provider: PriceProvider, symbol: string, currency: string) =>
  obterContentor().cotacoes.obterPreco(provider, symbol, currency)
);

/** Ativos cuja valorização automática de hoje já foi gravada neste pedido. */
const valorizacoesGravadasNoPedido = cache(() => new Set<string>());

/**
 * Cotação ao vivo de um ativo, se tiver fornecedor configurado (ver
 * src/adapters/quotes/httpQuoteProvider.ts) — null para ativos sem
 * price_provider/price_symbol (Certificados de Aforro, depósitos,
 * imóveis... não têm cotação de mercado nenhuma para obter) ou quando a
 * API falha/está sem chave. Nunca lança.
 */
async function obterPrecoAoVivo(asset: {
  priceProvider: PriceProvider | null;
  priceSymbol: string | null;
  currency: string;
}): Promise<number | null> {
  if (!asset.priceProvider || !asset.priceSymbol) return null;
  return obterPrecoDoPedido(asset.priceProvider, asset.priceSymbol, asset.currency);
}

/** Preço × unidades detidas até `asOf` — null se não houver cotação. */
function valorAoVivo(
  asset: { name: string; transactions: TxLite[] },
  price: number | null,
  asOf: Date
): number | null {
  const valor = marketValue(price, asset.transactions, asOf);
  // Unidades negativas = transações incoerentes (ver marketValue): avisa
  // quem olha para os logs, em vez de a gravação automática falhar na
  // restrição da base de dados sem dizer porquê.
  if (price !== null && valor === null) {
    console.warn(
      `[quotes] "${asset.name}" tem mais unidades vendidas do que compradas ` +
        `(${netQuantity(asset.transactions, asOf)}) — confirma as quantidades das transações. ` +
        "Até lá, usa a última valorização manual."
    );
  }
  return valor;
}

/** Chave de dia (yyyy-mm-dd, em UTC) — usada para comparar/gravar "hoje" de forma determinística, sem depender do fuso horário do servidor. */
function chaveDia(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Guarda automaticamente a valorização de hoje a partir da cotação ao vivo
 * — sem isto, "Evolução do valor" (que só lê valuation_snapshots, nunca a
 * cotação ao vivo) ficava sempre vazio para um ativo só com cotação
 * automática e nenhuma valorização manual. Upsert por (asset_id, date): só
 * a primeira chamada do dia grava de facto, as seguintes (outros renders
 * no mesmo dia) veem "hoje" já presente em asset.valuations e saem sem
 * tocar na base de dados. Nunca lança — uma falha aqui não pode partir a
 * página que só queria mostrar o valor atual.
 */
async function sincronizarValorizacaoAutomatica(
  asset: { id: string; valuations: { date: Date }[] },
  liveValue: number | null
): Promise<void> {
  if (liveValue === null) return;
  const hoje = chaveDia(new Date());
  if (asset.valuations.some((v) => chaveDia(v.date) === hoje)) return;
  // A lista de ativos partilhada no pedido não vê a gravação feita por
  // outra chamada no mesmo render — sem isto, o mesmo upsert ia duas vezes.
  const gravadas = valorizacoesGravadasNoPedido();
  if (gravadas.has(asset.id)) return;
  gravadas.add(asset.id);

  try {
    await obterContentor().valorizacoes.criarOuAtualizar({
      assetId: asset.id,
      date: new Date(hoje),
      value: liveValue,
      notes: "Cotação automática",
    });
  } catch (erro) {
    console.error(`[quotes] falha a guardar valorização automática (ativo ${asset.id}):`, erro);
  }
}

type AtivoComCotacao = {
  id: string;
  name: string;
  priceProvider: PriceProvider | null;
  priceSymbol: string | null;
  currency: string;
  transactions: TxLite[];
  valuations: { date: Date }[];
};

/** Cotação ao vivo + valor (preço × unidades) de um ativo, sincronizando também a valorização automática de hoje quando aplicável. */
async function precoEValorAoVivo(
  asset: AtivoComCotacao,
  asOf: Date
): Promise<{ livePrice: number | null; liveValue: number | null }> {
  const livePrice = await obterPrecoAoVivo(asset);
  const liveValue = valorAoVivo(asset, livePrice, asOf);
  await sincronizarValorizacaoAutomatica(asset, liveValue);
  return { livePrice, liveValue };
}

// Formato genérico de UUID (8-4-4-4-12 hex), não específico da v4 —
// aceita o que o próprio Postgres aceitaria numa coluna "uuid". Um id
// vindo da URL (ex.: /assets/qualquer-coisa) que não bata com isto nunca
// existe na base de dados — mas SEM esta verificação, "qualquer-coisa"
// ainda seguia até ao Supabase, que rejeita com "invalid input syntax for
// type uuid" (um erro do Postgres, não "não encontrado"): a exceção
// propagava por getAsset/getTransaction acima (nenhum tem try/catch) e a
// página caía na página de erro genérica do Next em vez de simplesmente
// 404 — apanhado ao verificar como a app reage a IDs inválidos na URL.
const REGEX_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function ehUuid(valor: string): boolean {
  return REGEX_UUID.test(valor);
}

export async function getAssets(options: { includeArchived?: boolean } = {}) {
  const assets = await listarAtivosDoPedido(options.includeArchived ?? false);
  const asOf = new Date();

  return Promise.all(
    assets.map(async (asset) => {
      const { liveValue } = await precoEValorAoVivo(asset, asOf);
      return {
        ...asset,
        financials: computeAssetFinancials(asset.transactions, asset.valuations, asOf, liveValue),
        transactionCount: asset.transactions.length,
      };
    })
  );
}

export async function getAsset(id: string) {
  if (!ehUuid(id)) return null;
  const asset = await obterContentor().ativos.obterPorId(id);
  if (!asset) return null;

  const asOf = new Date();
  const { livePrice, liveValue } = await precoEValorAoVivo(asset, asOf);

  return {
    ...asset,
    financials: computeAssetFinancials(asset.transactions, asset.valuations, asOf, liveValue),
    livePrice,
  };
}

export async function getAssetOptions() {
  return obterContentor().ativos.listarOpcoes();
}

export type TransactionFilters = {
  assetId?: string;
  type?: TransactionType;
  from?: string;
  to?: string;
  q?: string;
};

/** Movimentos por página no livro-razão. */
export const TRANSACOES_POR_PAGINA = 50;

const REGEX_DATA = /^\d{4}-\d{2}-\d{2}$/;

// Limites para valores vindos do URL: um "?page=" enorme passava do
// inteiro seguro do JS e o offset virava notação científica (o PostgREST
// recusava e a página rebentava); um "?q=" de milhares de caracteres dava
// trabalho inútil ao Postgres num "ilike". Nenhum uso real chega perto.
const PAGINA_MAXIMA = 100_000;
const PESQUISA_MAX_CARACTERES = 200;

function dataValida(valor: string | undefined): string | undefined {
  if (!valor || !REGEX_DATA.test(valor)) return undefined;
  return Number.isNaN(new Date(valor).getTime()) ? undefined : valor;
}

/**
 * Os filtros vêm diretamente do URL (?assetId=...&from=...) — um valor
 * malformado rebentava a página: "assetId" que não é UUID dava um erro do
 * Postgres, uma data inválida um RangeError em toISOString(). Valores
 * inválidos são ignorados (como se o filtro não existisse).
 */
function filtrosValidos(filters: TransactionFilters): TransactionFilters {
  const q = filters.q?.trim().slice(0, PESQUISA_MAX_CARACTERES);
  return {
    assetId: filters.assetId && ehUuid(filters.assetId) ? filters.assetId : undefined,
    type: filters.type,
    from: dataValida(filters.from),
    to: dataValida(filters.to),
    q: q ? q : undefined,
  };
}

export async function getTransactions(filters: TransactionFilters = {}, pagina = 1) {
  const paginaValida = Number.isSafeInteger(pagina) && pagina >= 1 ? Math.min(pagina, PAGINA_MAXIMA) : 1;
  const resultado = await obterContentor().transacoes.listar(filtrosValidos(filters), {
    pagina: paginaValida,
    porPagina: TRANSACOES_POR_PAGINA,
  });
  return {
    ...resultado,
    pagina: paginaValida,
    totalPaginas: Math.max(1, Math.ceil(resultado.total / TRANSACOES_POR_PAGINA)),
  };
}

export async function getTransaction(id: string) {
  if (!ehUuid(id)) return null;
  return obterContentor().transacoes.obterPorId(id);
}

export async function getRecentTransactions(limit = 8) {
  return obterContentor().transacoes.recentes(limit);
}

export async function getDashboardData() {
  // As transações recentes não dependem da lista de ativos — em paralelo,
  // em vez de esperar uma pela outra.
  const [assets, recentTransactions] = await Promise.all([
    listarAtivosDoPedido(false),
    getRecentTransactions(8),
  ]);
  const asOf = new Date();

  const ledgers = await Promise.all(
    assets.map(async (asset) => {
      const { livePrice } = await precoEValorAoVivo(asset, asOf);
      return toLedger(asset, livePrice);
    })
  );

  const performance = computeAssetPerformance(ledgers, asOf);
  // "Total investido" é o custo do que se detém em TODOS os ativos — ao
  // contrário de totalValue/sinceInceptionGain (computePortfolioTotals),
  // não depende de sabermos o valor atual de cada um.
  const totalInvested = performance.reduce((sum, row) => sum + row.costBasis, 0);
  const totals = computePortfolioTotals(performance);
  const { totalValue, sinceInceptionGain, sinceInceptionGainPercent, ativosSemValor } = totals;

  const ytd = computeYtd(ledgers, asOf);
  const allocation = computeAllocation(
    performance.map((row) => ({ category: row.category, currentValue: row.currentValue }))
  );
  const timeSeries = computePortfolioTimeSeries(ledgers, asOf);

  // Sparklines dos KpiCard: só a forma da tendência, por isso os valores de
  // "ganho" aqui ignoram o rendimento (dividendos/juros) que só entra no
  // sinceInceptionGain exato — suficiente para o traço, não substitui o
  // valor apresentado no cartão.
  const ytdSeries = timeSeries.filter((p) => new Date(p.date).getFullYear() === asOf.getFullYear());
  const asGainSeries = (series: TimeSeriesPoint[]) => series.map((p) => ({ date: p.date, value: p.value - p.invested }));

  // Já vem ordenado por P/L %. Só ganhos de um lado e só perdas do outro:
  // com poucos ativos, o mesmo aparecia em "Melhores" e em "Piores".
  const topPerformers = performance.filter((r) => (r.unrealizedPLPercent ?? 0) > 0).slice(0, 3);
  const bottomPerformers = performance.filter((r) => (r.unrealizedPLPercent ?? 0) < 0).slice(-3).reverse();

  const finalidades = new Map(assets.map((asset) => [asset.id, asset.purpose]));
  const reserves = computeReserves(performance.map((row) => ({ ...row, purpose: finalidades.get(row.id) ?? null })));

  return {
    kpis: {
      totalValue,
      totalInvested,
      sinceInceptionGain,
      sinceInceptionGainPercent,
      ytdGainAmount: ytd.gainAmount,
      ytdGainPercent: ytd.gainPercent,
      unrealizedPL: totals.unrealizedPL,
      realizedPL: totals.realizedPL,
      totalIncome: totals.totalIncome,
      xirr: computeXirr(ledgers, asOf),
    },
    health: {
      trailingIncome: computeTrailingIncome(ledgers, asOf),
      concentration: computeConcentration(performance),
      drawdown: computeDrawdown(ledgers, timeSeries, asOf),
      reserves,
    },
    // Os totais somam os montantes tal como estão, sem câmbio: a UI avisa
    // quando há ativos noutra moeda.
    outrasMoedas: [...new Set(assets.map((asset) => asset.currency))].filter((moeda) => moeda !== "EUR").sort(),
    // Ativos sem valor atual conhecido (sem cotação ao vivo bem-sucedida
    // nem valorização manual) — computePortfolioTotals/computeYtd
    // deixam-nos de fora de totalValue/sinceInceptionGain/ytdGain em vez
    // de os tratar como "valem 0"; isto avisa a UI que os totais são
    // parciais enquanto isso for verdade. O maior dos dois porque cada
    // cálculo pode excluir um conjunto ligeiramente diferente (YTD também
    // exige um V_start).
    ativosSemValor: Math.max(ativosSemValor, ytd.ativosSemValorFinal),
    trends: {
      totalValue: timeSeries.map((p) => p.value),
      totalInvested: timeSeries.map((p) => p.invested),
      sinceInceptionGain: timeSeries.map((p) => p.value - p.invested),
      ytdGain: ytdSeries.map((p) => p.value - p.invested),
    },
    context: {
      totalValue: formatTrendContext(computeTrendContext(timeSeries)),
      sinceInceptionGain: formatTrendContext(computeTrendContext(asGainSeries(timeSeries))),
      ytdGain: formatTrendContext(computeTrendContext(asGainSeries(ytdSeries), 2)),
    },
    allocation,
    timeSeries,
    performance,
    topPerformers,
    bottomPerformers,
    recentTransactions,
    hasAssets: assets.length > 0,
  };
}

/**
 * Perfil de quem está autenticado (cor de destaque, modo claro/escuro).
 * null também se a leitura falhar: é só aparência, e corre no layout — não
 * pode deitar abaixo a app inteira.
 */
export const getCurrentProfile = cache(async () => {
  const session = await getSession();
  if (!session) return null;
  try {
    return await obterContentor().perfis.obterPorId(session.sub);
  } catch (erro) {
    console.error("[perfil] falha a ler as preferências:", erro);
    return null;
  }
});

export async function getUsers() {
  return obterContentor().perfis.listar();
}

export type PoderDeCompraAtivo = {
  assetId: string;
  assetName: string;
  category: string;
  /** Etiqueta informativa (mostrada como badge) — já não determina a inclusão no KPI, que cobre todos os ativos. */
  purpose: "emergency_fund" | "savings" | null;
  currency: string;
  valorInvestido: number;
  /** Valor atual real (valorização/cotação) — null se nunca foi valorizado. */
  valorAtual: number | null;
  /** "valorizado" usa valorAtual real; "estimado" cai no valor investido (sem nenhuma valorização, assume-se que o dinheiro ficou parado — ver getPoderDeCompra). */
  origemValorAtual: "valorizado" | "estimado";
  poderDeCompra: PoderDeCompra | null;
  /** Erosão estimada por período, ao ritmo da inflação atual, presumindo o valor parado — ver estimarErosaoPeriodica (é uma projeção, não uma medição). null sem taxa de inflação conhecida. */
  erosaoPorPeriodo: Record<PeriodoInflacao, number> | null;
};

export type PoderDeCompraResultado = {
  ativos: PoderDeCompraAtivo[];
  /** Ganho do portefólio inteiro acima da inflação, em euros de hoje — null sem índice de preços ou sem valores. */
  ganhoReal: RealGain | null;
  taxaAnualInflacao: number | null;
  dataUltimoIndice: Date | null;
};

/**
 * KPI de poder de compra: compara o que foi investido em cada ativo (todo
 * o portefólio, ativos arquivados excluídos) com o que seria preciso ter
 * hoje só para acompanhar a inflação (ver core/services e
 * src/lib/inflation.ts para a matemática, README para a explicação
 * completa).
 */
export async function getPoderDeCompra(): Promise<PoderDeCompraResultado> {
  const dependencias = obterContentor();
  const asOf = new Date();

  const [assets, serieIndice] = await Promise.all([
    listarAtivosDoPedido(false),
    dependencias.inflacao.obterSerieIndice(),
  ]);

  const taxaAnual = taxaAnualAtual(serieIndice);
  const indiceAtual = indiceNaData(serieIndice, asOf);

  const ledgers: AssetLedger[] = [];
  const ativos = await Promise.all(
    assets.map(async (asset): Promise<PoderDeCompraAtivo> => {
      const { livePrice, liveValue } = await precoEValorAoVivo(asset, asOf);
      ledgers.push(toLedger(asset, livePrice));
      const financials = computeAssetFinancials(asset.transactions, asset.valuations, asOf, liveValue);

      // Sem nenhuma valorização/cotação, o valor "atual" mais honesto que
      // se pode assumir é o que foi investido (dinheiro parado, sem juro
      // registado) — isto é o próprio ponto do KPI: mesmo "parado", a
      // inflação já corroeu poder de compra, e é exatamente isso que se
      // quer mostrar em vez de esconder o ativo por falta de valorização.
      const valorAtualEstimado = financials.currentValue ?? financials.costBasis;

      // Cada compra/depósito conta a inflação desde a SUA data: usar a do
      // primeiro movimento para o total cobrava anos de inflação a um
      // reforço feito no mês passado.
      const indiceNoInvestimento = indiceMedioInvestido(
        serieIndice,
        asset.transactions.filter((tx) => TX_META[tx.type].costBasis === 1 && tx.date.getTime() <= asOf.getTime())
      );

      const poderDeCompra = calcularPoderDeCompra({
        valorInvestido: financials.costBasis,
        valorAtual: valorAtualEstimado,
        indiceNoInvestimento,
        indiceAtual,
      });

      const erosaoPorPeriodo: Record<PeriodoInflacao, number> | null =
        taxaAnual !== null
          ? {
              day: estimarErosaoPeriodica(valorAtualEstimado, taxaAnual, "day"),
              week: estimarErosaoPeriodica(valorAtualEstimado, taxaAnual, "week"),
              month: estimarErosaoPeriodica(valorAtualEstimado, taxaAnual, "month"),
              year: estimarErosaoPeriodica(valorAtualEstimado, taxaAnual, "year"),
            }
          : null;

      return {
        assetId: asset.id,
        assetName: asset.name,
        category: asset.category,
        purpose: asset.purpose,
        currency: asset.currency,
        valorInvestido: financials.costBasis,
        valorAtual: financials.currentValue,
        origemValorAtual: financials.currentValue !== null ? "valorizado" : "estimado",
        poderDeCompra,
        erosaoPorPeriodo,
      };
    })
  );

  return {
    ativos,
    ganhoReal: computeRealGain(ledgers, (data) => indiceNaData(serieIndice, data), asOf),
    taxaAnualInflacao: taxaAnual,
    dataUltimoIndice: serieIndice.length > 0 ? serieIndice[serieIndice.length - 1]!.date : null,
  };
}
