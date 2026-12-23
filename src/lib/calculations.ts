// Funções puras de cálculo do livro-razão. Nada aqui acede à base de dados —
// recebem arrays simples (vindos de src/lib/data.ts) e devolvem números.
//
// Filosofia: as transações (Transaction) formam o livro-razão, append-only.
// Os snapshots de valorização (ValuationSnapshot) são marcações manuais e
// independentes do valor de mercado. Não há totais derivados guardados na
// base de dados — está tudo calculado aqui, num único sítio testável.

import type { TransactionType } from "@/core/types";

export type TxLite = {
  type: TransactionType;
  date: Date;
  amount: number;
  /** Opcional: omitido nos testes/chamadas que não mexem em netQuantity — tratado como null. */
  quantity?: number | null;
};

export type SnapshotLite = {
  date: Date;
  value: number;
};

type TxMeta = { costBasis: 1 | -1 | 0; isIncome: boolean };

/**
 * Efeito de cada tipo de transação no cost basis (capital investido) e se
 * conta como rendimento. BUY/DEPOSIT/FEE aumentam o cost basis (dinheiro que
 * "entrou" no ativo); SELL/WITHDRAWAL reduzem-no; DIVIDEND/INTEREST são
 * rendimento puro e não alteram o cost basis.
 */
export const TX_META: Record<TransactionType, TxMeta> = {
  BUY: { costBasis: 1, isIncome: false },
  DEPOSIT: { costBasis: 1, isIncome: false },
  FEE: { costBasis: 1, isIncome: false },
  SELL: { costBasis: -1, isIncome: false },
  WITHDRAWAL: { costBasis: -1, isIncome: false },
  DIVIDEND: { costBasis: 0, isIncome: true },
  INTEREST: { costBasis: 0, isIncome: true },
};

function upTo<T extends { date: Date }>(items: T[], asOf: Date): T[] {
  return items.filter((item) => item.date.getTime() <= asOf.getTime());
}

/** Soma de amount × sinal do tipo, até (inclusive) `asOf`. */
export function netInvested(transactions: TxLite[], asOf: Date = new Date()): number {
  return upTo(transactions, asOf).reduce(
    (sum, tx) => sum + tx.amount * TX_META[tx.type].costBasis,
    0
  );
}

/**
 * Unidades detidas (BUY soma, SELL subtrai), até (inclusive) `asOf`.
 * Transações sem quantidade (depósitos, comissões, dividendos... — ver
 * NewTransaction, quantity é null para ativos "sem unidades") são ignoradas.
 * Usado só para cruzar com a cotação ao vivo (ver src/lib/data.ts,
 * obterPrecoAoVivo) — sem cotação configurada, nunca é chamada.
 */
export function netQuantity(transactions: TxLite[], asOf: Date = new Date()): number {
  return upTo(transactions, asOf).reduce((sum, tx) => {
    if (tx.quantity == null) return sum;
    if (tx.type === "BUY") return sum + tx.quantity;
    if (tx.type === "SELL") return sum - tx.quantity;
    return sum;
  }, 0);
}

/**
 * Valor de mercado (preço × unidades detidas) — null sem cotação, ou quando
 * as unidades dão negativas: mais vendidas do que compradas (uma venda
 * registada sem a compra, ou uma compra sem quantidade preenchida). Um
 * valor negativo não existe; antes, entrava no valor atual e nos totais do
 * dashboard e a gravação automática da valorização de hoje falhava na
 * restrição "value >= 0" da base de dados. Com null, o ativo usa a última
 * valorização manual, como quando não há cotação.
 */
export function marketValue(price: number | null | undefined, transactions: TxLite[], asOf: Date = new Date()): number | null {
  if (price == null) return null;
  const quantity = netQuantity(transactions, asOf);
  return quantity < 0 ? null : price * quantity;
}

/** Soma de DIVIDEND + INTEREST, até (inclusive) `asOf`. */
export function incomeReceived(transactions: TxLite[], asOf: Date = new Date()): number {
  return upTo(transactions, asOf).reduce(
    (sum, tx) => sum + (TX_META[tx.type].isIncome ? tx.amount : 0),
    0
  );
}

/** Fluxo líquido de capital (só cost-basis-affecting) entre duas datas (inclusive). */
export function netFlowBetween(transactions: TxLite[], start: Date, end: Date): number {
  return transactions
    .filter((tx) => tx.date.getTime() >= start.getTime() && tx.date.getTime() <= end.getTime())
    .reduce((sum, tx) => sum + tx.amount * TX_META[tx.type].costBasis, 0);
}

/** Rendimento entre duas datas (inclusive). */
export function incomeBetween(transactions: TxLite[], start: Date, end: Date): number {
  return transactions
    .filter((tx) => tx.date.getTime() >= start.getTime() && tx.date.getTime() <= end.getTime())
    .reduce((sum, tx) => sum + (TX_META[tx.type].isIncome ? tx.amount : 0), 0);
}

/** Último snapshot com data ≤ asOf, ou null se não existir nenhum. */
export function latestValue(snapshots: SnapshotLite[], asOf: Date = new Date()): number | null {
  const candidates = upTo(snapshots, asOf);
  if (candidates.length === 0) return null;
  return candidates.reduce((latest, s) => (s.date.getTime() > latest.date.getTime() ? s : latest))
    .value;
}

/**
 * Efeito de um movimento no VALOR do ativo (não no capital investido):
 * compras e depósitos somam, vendas e levantamentos subtraem. Uma comissão
 * conta para o custo mas não fica no ativo; dividendos e juros são
 * rendimento, contado à parte.
 */
function flowIntoValue(tx: TxLite): number {
  if (tx.type === "BUY" || tx.type === "DEPOSIT") return tx.amount;
  if (tx.type === "SELL" || tx.type === "WITHDRAWAL") return -tx.amount;
  return 0;
}

/** Soma de flowIntoValue em ]after, until]. */
function valueFlowBetween(transactions: TxLite[], after: Date, until: Date): number {
  return transactions
    .filter((tx) => tx.date.getTime() > after.getTime() && tx.date.getTime() <= until.getTime())
    .reduce((sum, tx) => sum + flowIntoValue(tx), 0);
}

/**
 * Última valorização até `asOf`, mais o que entrou/saiu DEPOIS dela. Sem
 * isto, reforçar 500 € um ativo avaliado no mês passado aparecia como uma
 * perda de 500 € (o investido subia, o valor não) até à valorização
 * seguinte. Movimentos do próprio dia da valorização contam como já
 * incluídos nela. null sem nenhuma valorização.
 */
export function manualValue(
  transactions: TxLite[],
  snapshots: SnapshotLite[],
  asOf: Date = new Date()
): number | null {
  const candidates = upTo(snapshots, asOf);
  if (candidates.length === 0) return null;
  const last = candidates.reduce((a, b) => (b.date.getTime() > a.date.getTime() ? b : a));
  return Math.max(0, last.value + valueFlowBetween(transactions, last.date, asOf));
}

export type CostBasis = {
  /** Custo do que ainda se detém (nunca negativo). */
  costBasis: number;
  /** Ganho (ou perda) já fechado por vendas/levantamentos. */
  realizedPL: number;
  /** Tudo o que alguma vez entrou no ativo (compras, depósitos, comissões). */
  grossInvested: number;
};

/**
 * Que parte do ativo saiu numa venda/levantamento SEM quantidades: o valor
 * recebido a dividir pelo valor do ativo imediatamente antes, estimado pela
 * valorização mais próxima da data. null sem nenhuma valorização.
 */
function estimateSoldFraction(tx: TxLite, transactions: TxLite[], snapshots: SnapshotLite[]): number | null {
  const time = tx.date.getTime();
  let best: { distance: number; valueBefore: number } | null = null;

  for (const snapshot of snapshots) {
    const distance = Math.abs(snapshot.date.getTime() - time);
    if (best && distance >= best.distance) continue;
    const valueBefore =
      snapshot.date.getTime() < time
        ? snapshot.value + valueFlowBetween(transactions, snapshot.date, tx.date) + tx.amount
        : snapshot.value - valueFlowBetween(transactions, tx.date, snapshot.date) + tx.amount;
    if (valueBefore > 0) best = { distance, valueBefore };
  }

  return best ? Math.min(1, tx.amount / best.valueBefore) : null;
}

/**
 * Custo médio ponderado: cada venda leva consigo a parte proporcional do
 * custo, e a diferença para o valor recebido é ganho REALIZADO. Antes, o
 * valor da venda era subtraído por inteiro ao investido — comprar 1000 €,
 * vender 900 € e ficar com 600 € mostrava "+500%" sobre os 100 € que
 * sobravam (e um investido negativo quando se vendia com lucro).
 *
 * Parte vendida, por ordem de preferência: quantidades; valorização mais
 * próxima (estimateSoldFraction); ou, sem nada disso, recupera-se primeiro
 * o custo e só o excedente é ganho.
 *
 * Mantém sempre: netInvested = costBasis − realizedPL.
 */
export function computeCostBasis(
  transactions: TxLite[],
  snapshots: SnapshotLite[] = [],
  asOf: Date = new Date()
): CostBasis {
  // No mesmo dia, entradas antes de saídas: não se vende o que não se tem.
  const ordered = upTo(transactions, asOf).sort(
    (a, b) => a.date.getTime() - b.date.getTime() || TX_META[b.type].costBasis - TX_META[a.type].costBasis
  );
  const known = upTo(snapshots, asOf);

  let costBasis = 0;
  let realizedPL = 0;
  let grossInvested = 0;
  let units = 0;
  let unitsReliable = true;

  for (const tx of ordered) {
    const effect = TX_META[tx.type].costBasis;
    if (effect === 0) continue;

    if (effect === 1) {
      costBasis += tx.amount;
      grossInvested += tx.amount;
      if (tx.type === "BUY") {
        if (tx.quantity == null) unitsReliable = false;
        else units += tx.quantity;
      }
      continue;
    }

    let removed: number;
    if (tx.type === "SELL" && tx.quantity != null && unitsReliable && units > 0) {
      removed = costBasis * Math.min(1, tx.quantity / units);
      units = Math.max(0, units - tx.quantity);
    } else {
      if (tx.type === "SELL") unitsReliable = false;
      const fraction = estimateSoldFraction(tx, transactions, known);
      removed = fraction === null ? Math.min(costBasis, tx.amount) : costBasis * fraction;
    }
    costBasis -= removed;
    realizedPL += tx.amount - removed;
  }

  return { costBasis, realizedPL, grossInvested };
}

export type AssetFinancials = CostBasis & {
  /** Entradas menos saídas de capital (pode ser negativo depois de vender com lucro) — para mostrar, usar costBasis. */
  netInvested: number;
  currentValue: number | null;
  /** De onde veio `currentValue`: cotação ao vivo (API), última valorização manual, ou null (nenhuma das duas). */
  currentValueSource: "live" | "manual" | null;
  /** Valor atual − custo do que ainda se detém. */
  unrealizedPL: number | null;
  unrealizedPLPercent: number | null;
  incomeReceived: number;
  /** Não realizado + realizado + rendimento. */
  totalReturn: number | null;
  /** Sobre tudo o que foi investido (grossInvested). */
  totalReturnPercent: number | null;
};

/**
 * Métricas "desde sempre" de um ativo, a uma data de referência (por
 * omissão, hoje). `currentValue` vem, por ordem de preferência, da cotação
 * ao vivo (`liveValue`, preço de mercado × unidades detidas — ver
 * src/lib/data.ts) ou, na sua ausência, da última valorização manual
 * (snapshot). Fica null se não houver nenhuma das duas — nesse caso P/L e
 * retorno total também ficam null (não se pode concluir nada sobre
 * desempenho sem um valor atual).
 */
export function computeAssetFinancials(
  transactions: TxLite[],
  snapshots: SnapshotLite[],
  asOf: Date = new Date(),
  liveValue: number | null = null
): AssetFinancials {
  const invested = netInvested(transactions, asOf);
  const cost = computeCostBasis(transactions, snapshots, asOf);
  const manual = manualValue(transactions, snapshots, asOf);
  const currentValue = liveValue ?? manual;
  const currentValueSource: AssetFinancials["currentValueSource"] =
    liveValue !== null ? "live" : manual !== null ? "manual" : null;
  const income = incomeReceived(transactions, asOf);

  const unrealizedPL = currentValue === null ? null : currentValue - cost.costBasis;
  // Menos de um cêntimo de custo é resíduo de arredondamento, não uma base.
  const unrealizedPLPercent =
    unrealizedPL === null || cost.costBasis < 0.01 ? null : unrealizedPL / cost.costBasis;
  const totalReturn = unrealizedPL === null ? null : unrealizedPL + cost.realizedPL + income;
  const totalReturnPercent =
    totalReturn === null || cost.grossInvested === 0 ? null : totalReturn / cost.grossInvested;

  return {
    ...cost,
    netInvested: invested,
    currentValue,
    currentValueSource,
    unrealizedPL,
    unrealizedPLPercent,
    incomeReceived: income,
    totalReturn,
    totalReturnPercent,
  };
}

export type AssetLedger = {
  id: string;
  name: string;
  category: string;
  currency: string;
  transactions: TxLite[];
  snapshots: SnapshotLite[];
  /** Preço unitário ao vivo (ver src/lib/data.ts, obterPrecoAoVivo) — omitido/null quando o ativo não tem cotação configurada ou a API falhou. */
  livePrice?: number | null;
};

/** Valor de um ativo a uma data: cotação ao vivo, senão valorização manual, senão null. */
function currentAssetValue(asset: AssetLedger, asOf: Date): number | null {
  return marketValue(asset.livePrice, asset.transactions, asOf) ?? manualValue(asset.transactions, asset.snapshots, asOf);
}

/** Denominador do Modified Dietz: capital inicial + fluxos × fração do período que faltava. */
function averageCapitalInvested(startValue: number, flows: TxLite[], start: Date, end: Date): number {
  const firstFlow = Math.min(...flows.map((tx) => tx.date.getTime()));
  const from = startValue > 0 || flows.length === 0 ? start.getTime() : firstFlow;
  const length = end.getTime() - from;
  if (length <= 0) return startValue;
  return flows.reduce(
    (sum, tx) => sum + tx.amount * TX_META[tx.type].costBasis * ((end.getTime() - tx.date.getTime()) / length),
    startValue
  );
}

export type YtdResult = {
  year: number;
  startValue: number;
  endValue: number;
  netFlow: number;
  income: number;
  gainAmount: number;
  gainPercent: number | null;
  /**
   * Nº de ativos sem valor final conhecido (sem cotação ao vivo nem
   * valorização manual) — ficam de fora de startValue/endValue/gainAmount,
   * nunca tratados como "valem 0" (ver computeYtd).
   */
  ativosSemValorFinal: number;
};

/**
 * Ganho YTD do portefólio (soma dos ativos com valor final conhecido):
 *   Ganho € = (V_end − V_start − netFlowYTD) + incomeYTD
 *   Ganho % = Ganho € ÷ capital médio investido no período (Modified Dietz)
 *
 * V_start de cada ativo, individualmente, é o último snapshot antes do
 * início do ano — ou, na ausência de um (ex.: ativo novo este ano, ou só
 * começou a ser valorizado depois), o cost basis nessa mesma data como
 * aproximação. O fallback é calculado por ativo, não a nível do portefólio:
 * somar primeiro e só depois decidir "portefólio inteiro sem snapshot vs.
 * com" esconderia o caso comum de uma carteira mista (alguns ativos com
 * snapshot de fecho de ano, outros sem) — sem isto, o capital investido
 * antes do ano nos ativos "sem" ficaria de fora tanto de V_start como do
 * netFlowYTD (que só conta fluxos DENTRO do ano), inflacionando
 * artificialmente o ganho em euros exibido (ver src/lib/calculations.test.ts,
 * "gainAmount inclui o cost basis pré-ano quando falta snapshot de arranque").
 *
 * V_end vem, por ativo, da cotação ao vivo (livePrice × unidades detidas —
 * ver netQuantity) quando disponível, senão da última valorização manual.
 * Um ativo sem NENHuma das duas (nunca foi valorizado, e sem cotação ao
 * vivo bem-sucedida) fica de fora do somatório inteiro — start, end,
 * netFlow E income desse ativo — em vez de "valer 0": um ativo cujo valor
 * não se conhece não é o mesmo que um ativo que vale zero, e tratá-lo como
 * zero fazia o ganho aparecer artificialmente negativo (quase igual ao
 * capital investido, com o sinal trocado) assim que um ativo era criado e
 * ainda não tinha nem cotação nem valorização — ver
 * "ganho fica de fora de ativos sem valor final conhecido, não trata como
 * zero" em calculations.test.ts. Tem de ser tudo-ou-nada por ativo (nunca
 * só endValue de fora com netFlow/income a entrar) para a fórmula acima
 * continuar a bater certo — misturar âmbitos diferentes dava o mesmo tipo
 * de erro, só que mais difícil de detetar.
 *
 * A percentagem divide pelo capital MÉDIO do período (Modified Dietz):
 * V_start + cada reforço/levantamento pesado pela fração do período em que
 * esteve investido. Dividir só por V_start dava +100% a quem ganhava 1000 €
 * num ano em que começou com 1000 € e reforçou 9000 €. Numa carteira que
 * só começou este ano, o período conta desde o primeiro movimento.
 */
export function computeYtd(assets: AssetLedger[], asOf: Date = new Date()): YtdResult {
  const year = asOf.getFullYear();
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const dayBeforeYearStart = new Date(yearStart.getTime() - 1);

  let startValue = 0;
  let endValue = 0;
  let netFlow = 0;
  let income = 0;
  let ativosSemValorFinal = 0;
  const flows: TxLite[] = [];

  for (const asset of assets) {
    const vEnd = currentAssetValue(asset, asOf);

    if (vEnd === null) {
      ativosSemValorFinal += 1;
      continue;
    }

    const vStart = manualValue(asset.transactions, asset.snapshots, dayBeforeYearStart);
    startValue += vStart ?? netInvested(asset.transactions, dayBeforeYearStart);
    endValue += vEnd;
    netFlow += netFlowBetween(asset.transactions, yearStart, asOf);
    income += incomeBetween(asset.transactions, yearStart, asOf);
    for (const tx of asset.transactions) {
      const time = tx.date.getTime();
      if (TX_META[tx.type].costBasis !== 0 && time >= yearStart.getTime() && time <= asOf.getTime()) flows.push(tx);
    }
  }

  const gainAmount = endValue - startValue - netFlow + income;
  const averageCapital = averageCapitalInvested(startValue, flows, yearStart, asOf);
  const gainPercent = averageCapital > 0 ? gainAmount / averageCapital : null;

  return { year, startValue, endValue, netFlow, income, gainAmount, gainPercent, ativosSemValorFinal };
}

export type AllocationSlice = { category: string; value: number; pct: number };

/** Alocação por categoria, a partir do valor atual de cada ativo. */
export function computeAllocation(
  assets: { category: string; currentValue: number | null }[]
): AllocationSlice[] {
  const totals = new Map<string, number>();
  let total = 0;

  for (const asset of assets) {
    const value = asset.currentValue ?? 0;
    if (value <= 0) continue;
    totals.set(asset.category, (totals.get(asset.category) ?? 0) + value);
    total += value;
  }

  return Array.from(totals.entries())
    .map(([category, value]) => ({ category, value, pct: total > 0 ? value / total : 0 }))
    .sort((a, b) => b.value - a.value);
}

export type TrendContext = {
  direction: "up" | "down" | "flat";
  /** Fração (0.05 = 5%) do valor mais recente vs. a média da janela — não percentagem já formatada. */
  percentVsAverage: number;
  windowMonths: number;
};

/**
 * Compara o último ponto de uma série temporal com a média dos últimos
 * "windowMonths" — dá o "cruzamento" que aparece nos KpiCard do dashboard
 * (ex: "3.2% acima da média dos últimos 6 meses"). Devolve null quando não
 * há histórico suficiente para a janela ter significado (menos de 2 pontos,
 * ou média zero — evita dividir por zero).
 */
export function computeTrendContext(
  series: { date: string; value: number }[],
  windowMonths = 6
): TrendContext | null {
  if (series.length < 2) return null;

  const last = series[series.length - 1]!;
  const asOf = new Date(last.date);
  const windowStart = new Date(asOf);
  windowStart.setMonth(windowStart.getMonth() - windowMonths);

  const windowPoints = series.filter((p) => new Date(p.date) >= windowStart);
  if (windowPoints.length < 2) return null;

  const average = windowPoints.reduce((sum, p) => sum + p.value, 0) / windowPoints.length;
  if (average === 0) return null;

  const percentVsAverage = (last.value - average) / Math.abs(average);
  const direction = percentVsAverage > 0.001 ? "up" : percentVsAverage < -0.001 ? "down" : "flat";

  return { direction, percentVsAverage, windowMonths };
}

export type TimeSeriesPoint = { date: string; value: number; invested: number };

/**
 * Série temporal do valor do portefólio: em cada data com pelo menos uma
 * valorização, soma-se o valor de cada ativo (última valorização +
 * movimentos posteriores, ver manualValue) e o custo do que se detinha.
 * A diferença entre as duas linhas é a P/L não realizada.
 *
 * Um ativo que só começou a ser avaliado mais tarde entra ao custo até lá
 * (antes valia 0 € mas contava como investido: parecia uma perda). Um que
 * nunca foi avaliado fica de fora das duas linhas, como nos totais.
 *
 * Com `asOf`, o último ponto é o valor de agora (cotação ao vivo incluída),
 * para o gráfico acabar no mesmo número que os cartões mostram.
 */
export function computePortfolioTimeSeries(assets: AssetLedger[], asOf?: Date): TimeSeriesPoint[] {
  const valued = assets.filter(
    (asset) => asset.snapshots.length > 0 || (asOf !== undefined && currentAssetValue(asset, asOf) !== null)
  );

  const allDates = new Set<number>();
  for (const asset of valued) {
    for (const snapshot of asset.snapshots) {
      if (!asOf || snapshot.date.getTime() <= asOf.getTime()) allDates.add(snapshot.date.getTime());
    }
  }

  const pointAt = (date: Date, live: boolean): TimeSeriesPoint => {
    let value = 0;
    let invested = 0;
    for (const asset of valued) {
      const { costBasis } = computeCostBasis(asset.transactions, asset.snapshots, date);
      const known = live ? currentAssetValue(asset, date) : manualValue(asset.transactions, asset.snapshots, date);
      value += known ?? costBasis;
      invested += costBasis;
    }
    return { date: date.toISOString().slice(0, 10), value, invested };
  };

  const points = Array.from(allDates)
    .sort((a, b) => a - b)
    .map((time) => pointAt(new Date(time), false));

  if (asOf && valued.length > 0) {
    const now = pointAt(asOf, true);
    if (points[points.length - 1]?.date === now.date) points.pop();
    points.push(now);
  }
  return points;
}

export type AssetPerformanceRow = AssetFinancials & {
  id: string;
  name: string;
  category: string;
  currency: string;
};

/** Uma linha por ativo, ordenada por P/L % (melhor primeiro; sem valorização fica no fim). */
export function computeAssetPerformance(
  assets: AssetLedger[],
  asOf: Date = new Date()
): AssetPerformanceRow[] {
  return assets
    .map((asset) => {
      const liveValue = marketValue(asset.livePrice, asset.transactions, asOf);
      return {
        id: asset.id,
        name: asset.name,
        category: asset.category,
        currency: asset.currency,
        ...computeAssetFinancials(asset.transactions, asset.snapshots, asOf, liveValue),
      };
    })
    .sort((a, b) => {
      if (a.unrealizedPLPercent === null) return 1;
      if (b.unrealizedPLPercent === null) return -1;
      return b.unrealizedPLPercent - a.unrealizedPLPercent;
    });
}

export type PortfolioTotals = {
  /** Soma do valor atual só dos ativos com valor conhecido (cotação ao vivo ou valorização manual). */
  totalValue: number;
  /** Custo do que se detém, só dos ativos com valor conhecido — âmbito igual ao de totalValue, para o ganho ficar comparável. */
  investedComValorConhecido: number;
  /** Ganho em aberto (valor − custo) e já fechado em vendas, dos mesmos ativos. */
  unrealizedPL: number;
  realizedPL: number;
  sinceInceptionGain: number;
  /** Sobre tudo o que foi investido nesses ativos, incluindo o que já foi vendido. */
  sinceInceptionGainPercent: number | null;
  /** Rendimento (dividendos/juros) de TODOS os ativos — ao contrário de totalValue, isto é sempre um facto conhecido, não depende de cotação nenhuma. */
  totalIncome: number;
  /** Nº de ativos sem valor atual conhecido — excluídos de totalValue/sinceInceptionGain, nunca tratados como "valem 0" (ver computePortfolioTotals). */
  ativosSemValor: number;
};

/**
 * Totais do portefólio a partir de computeAssetPerformance. Um ativo sem
 * valor atual conhecido (currentValue null — sem cotação ao vivo bem-
 * sucedida nem valorização manual) fica de FORA de totalValue e do capital
 * investido usado no ganho, em vez de contar como "vale 0": um ativo criado
 * hoje, ainda sem nenhuma valorização, não perdeu o que foi investido nele
 * — só ainda não sabemos quanto vale. Tratá-lo como zero fazia
 * "Ganho desde o início" aparecer quase igual a "-Total investido" assim
 * que se criava um ativo novo, mesmo sem ele ter perdido valor nenhum (ver
 * "sinceInceptionGain ignora ativos sem valor atual, não trata como zero"
 * em calculations.test.ts). `ativosSemValor` existe para a UI poder avisar
 * que os totais são parciais em vez de aparentar precisão que não existe.
 *
 * totalIncome fica de fora desta exclusão — rendimento já recebido é um
 * facto conhecido pelas transações, não depende de sabermos o valor atual.
 */
export function computePortfolioTotals(performance: AssetPerformanceRow[]): PortfolioTotals {
  let totalValue = 0;
  let investedComValorConhecido = 0;
  let grossInvested = 0;
  let realizedPL = 0;
  let incomeComValorConhecido = 0;
  let totalIncome = 0;
  let ativosSemValor = 0;

  for (const row of performance) {
    totalIncome += row.incomeReceived;
    if (row.currentValue === null) {
      ativosSemValor += 1;
      continue;
    }
    totalValue += row.currentValue;
    investedComValorConhecido += row.costBasis;
    grossInvested += row.grossInvested;
    realizedPL += row.realizedPL;
    incomeComValorConhecido += row.incomeReceived;
  }

  const unrealizedPL = totalValue - investedComValorConhecido;
  const sinceInceptionGain = unrealizedPL + realizedPL + incomeComValorConhecido;
  const sinceInceptionGainPercent = grossInvested > 0 ? sinceInceptionGain / grossInvested : null;

  return {
    totalValue,
    investedComValorConhecido,
    unrealizedPL,
    realizedPL,
    sinceInceptionGain,
    sinceInceptionGainPercent,
    totalIncome,
    ativosSemValor,
  };
}

// ── Rentabilidade anualizada, risco e composição ─────────────────────────

const DIA_MS = 86_400_000;
/** Abaixo disto, anualizar transforma uma oscilação de dias numa taxa absurda. */
const DIAS_MINIMOS_XIRR = 90;

/**
 * XIRR: a taxa anual constante que explica o valor de hoje a partir das
 * datas e montantes de cada movimento — comparável com um depósito ou um
 * índice, ao contrário do ganho acumulado. Só com ativos de valor
 * conhecido. null com menos de 90 dias de histórico ou sem solução.
 *
 * Bisseção (não Newton): mais lenta mas nunca diverge.
 */
export function computeXirr(assets: AssetLedger[], asOf: Date = new Date()): number | null {
  const flows: { time: number; amount: number }[] = [];
  for (const asset of assets) {
    const value = currentAssetValue(asset, asOf);
    if (value === null) continue;
    for (const tx of upTo(asset.transactions, asOf)) {
      // do ponto de vista do bolso: investir é sair dinheiro, receber é entrar
      flows.push({ time: tx.date.getTime(), amount: TX_META[tx.type].costBasis === 1 ? -tx.amount : tx.amount });
    }
    if (value > 0) flows.push({ time: asOf.getTime(), amount: value });
  }
  if (!flows.some((f) => f.amount < 0) || !flows.some((f) => f.amount > 0)) return null;

  const start = Math.min(...flows.map((f) => f.time));
  if (asOf.getTime() - start < DIAS_MINIMOS_XIRR * DIA_MS) return null;

  const presentValue = (rate: number) =>
    flows.reduce((sum, f) => sum + f.amount / Math.pow(1 + rate, (f.time - start) / (365 * DIA_MS)), 0);

  let low = -0.9999;
  let high = 100;
  let lowValue = presentValue(low);
  if (!Number.isFinite(lowValue) || lowValue * presentValue(high) > 0) return null;

  for (let i = 0; i < 200 && high - low > 1e-9; i++) {
    const middle = (low + high) / 2;
    const value = presentValue(middle);
    if (value * lowValue > 0) {
      low = middle;
      lowValue = value;
    } else {
      high = middle;
    }
  }
  return (low + high) / 2;
}

export type RealGain = {
  /** Ganho em euros de hoje, acima (ou abaixo) da inflação. */
  amount: number;
  percent: number | null;
};

/**
 * Ganho real do portefólio: cada movimento é trazido para euros de hoje
 * pelo índice de preços da sua data. Um reforço do mês passado quase não
 * leva inflação; um de há dez anos leva a dos dez anos.
 * `indexAt` devolve o índice de uma data (null = sem dados → resultado null).
 */
export function computeRealGain(
  assets: AssetLedger[],
  indexAt: (date: Date) => number | null,
  asOf: Date = new Date()
): RealGain | null {
  const indexNow = indexAt(asOf);
  if (!indexNow) return null;

  let amount = 0;
  let invested = 0;
  let hasValue = false;
  for (const asset of assets) {
    const value = currentAssetValue(asset, asOf);
    if (value === null) continue;
    hasValue = true;
    amount += value;
    for (const tx of upTo(asset.transactions, asOf)) {
      const index = indexAt(tx.date);
      if (!index) return null;
      const today = tx.amount * (indexNow / index);
      if (TX_META[tx.type].costBasis === 1) {
        amount -= today;
        invested += today;
      } else {
        amount += today;
      }
    }
  }
  return hasValue ? { amount, percent: invested > 0 ? amount / invested : null } : null;
}

export type Drawdown = {
  /** Maior queda desde um pico (fração ≤ 0). */
  max: number;
  /** Distância de hoje ao pico mais alto (fração ≤ 0). */
  current: number;
};

/**
 * Queda máxima do DESEMPENHO, não do saldo: entre cada par de pontos
 * desconta-se o que entrou e saiu, senão um levantamento parecia um crash
 * e um reforço escondia uma queda. null com menos de dois pontos.
 */
export function computeDrawdown(assets: AssetLedger[], series: TimeSeriesPoint[], asOf: Date = new Date()): Drawdown | null {
  if (series.length < 2) return null;
  const valued = assets.filter((asset) => currentAssetValue(asset, asOf) !== null);

  let index = 1;
  let peak = 1;
  let max = 0;
  for (let i = 1; i < series.length; i++) {
    const previous = series[i - 1]!;
    const point = series[i]!;
    let flow = 0;
    let income = 0;
    for (const asset of valued) {
      for (const tx of asset.transactions) {
        const day = tx.date.toISOString().slice(0, 10);
        if (day <= previous.date || day > point.date) continue;
        flow += flowIntoValue(tx);
        if (TX_META[tx.type].isIncome) income += tx.amount;
      }
    }
    const base = previous.value + flow / 2;
    if (base > 0) index *= Math.max(0, 1 + (point.value - previous.value - flow + income) / base);
    peak = Math.max(peak, index);
    max = Math.min(max, index / peak - 1);
  }
  return { max, current: index / peak - 1 };
}

export type Concentration = { id: string; name: string; share: number };

/** O maior ativo e o seu peso no valor conhecido do portefólio. */
export function computeConcentration(performance: AssetPerformanceRow[]): Concentration | null {
  const valued = performance.filter((row) => (row.currentValue ?? 0) > 0);
  const total = valued.reduce((sum, row) => sum + row.currentValue!, 0);
  if (total <= 0) return null;
  const largest = valued.reduce((a, b) => (b.currentValue! > a.currentValue! ? b : a));
  return { id: largest.id, name: largest.name, share: largest.currentValue! / total };
}

export type TrailingIncome = { amount: number; yield: number | null };

/** Dividendos e juros dos últimos 12 meses, e o que rendem sobre o valor atual (só ativos com valor conhecido). */
export function computeTrailingIncome(assets: AssetLedger[], asOf: Date = new Date()): TrailingIncome {
  const start = new Date(asOf);
  start.setUTCFullYear(start.getUTCFullYear() - 1);
  // exclusivo no início: um dividendo de há exatamente um ano já saiu da janela
  start.setTime(start.getTime() + 1);

  let amount = 0;
  let incomeOfValued = 0;
  let value = 0;
  for (const asset of assets) {
    const income = incomeBetween(asset.transactions, start, asOf);
    amount += income;
    const current = currentAssetValue(asset, asOf);
    if (current === null) continue;
    incomeOfValued += income;
    value += current;
  }
  return { amount, yield: value > 0 ? incomeOfValued / value : null };
}

export type Reserves = { emergencyFund: number; savings: number; total: number; share: number };

/** Dinheiro marcado como fundo de emergência/poupança. Sem valorização conta ao custo: dinheiro parado vale o que lá está. */
export function computeReserves(
  rows: { purpose: "emergency_fund" | "savings" | null; currentValue: number | null; costBasis: number }[]
): Reserves {
  let emergencyFund = 0;
  let savings = 0;
  let portfolio = 0;
  for (const row of rows) {
    const value = row.currentValue ?? row.costBasis;
    portfolio += value;
    if (row.purpose === "emergency_fund") emergencyFund += value;
    if (row.purpose === "savings") savings += value;
  }
  const total = emergencyFund + savings;
  return { emergencyFund, savings, total, share: portfolio > 0 ? total / portfolio : 0 };
}
