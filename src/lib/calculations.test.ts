import { describe, expect, it } from "vitest";
import {
  netInvested,
  netQuantity,
  marketValue,
  incomeReceived,
  computeAssetFinancials,
  computeYtd,
  computeAllocation,
  computePortfolioTimeSeries,
  computeAssetPerformance,
  computePortfolioTotals,
  computeTrendContext,
  computeCostBasis,
  computeConcentration,
  computeDrawdown,
  computeRealGain,
  computeReserves,
  computeTrailingIncome,
  computeXirr,
  manualValue,
  type AssetLedger,
  type AssetPerformanceRow,
  type TxLite,
} from "@/lib/calculations";

function tx(over: Partial<TxLite>): TxLite {
  return { type: "BUY", date: new Date("2026-01-01"), amount: 100, quantity: null, ...over };
}

describe("netInvested", () => {
  it("soma BUY/DEPOSIT/FEE e subtrai SELL/WITHDRAWAL", () => {
    const txs = [tx({ type: "BUY", amount: 100 }), tx({ type: "FEE", amount: 5 }), tx({ type: "SELL", amount: 30 })];
    expect(netInvested(txs)).toBe(75);
  });

  it("DIVIDEND/INTEREST não afetam o cost basis", () => {
    expect(netInvested([tx({ type: "DIVIDEND", amount: 50 })])).toBe(0);
  });

  it("ignora transações depois de asOf", () => {
    const txs = [tx({ date: new Date("2026-01-01"), amount: 100 }), tx({ date: new Date("2026-06-01"), amount: 200 })];
    expect(netInvested(txs, new Date("2026-03-01"))).toBe(100);
  });
});

describe("incomeReceived", () => {
  it("soma só DIVIDEND + INTEREST", () => {
    const txs = [tx({ type: "DIVIDEND", amount: 10 }), tx({ type: "INTEREST", amount: 5 }), tx({ type: "BUY", amount: 100 })];
    expect(incomeReceived(txs)).toBe(15);
  });
});

describe("marketValue", () => {
  it("preço × unidades detidas", () => {
    const txs = [tx({ type: "BUY", quantity: 10 }), tx({ type: "SELL", quantity: 4 })];
    expect(marketValue(2.5, txs)).toBe(15);
  });

  it("sem cotação, não há valor de mercado", () => {
    expect(marketValue(null, [tx({ type: "BUY", quantity: 10 })])).toBeNull();
  });

  it("tudo vendido vale 0 (não null)", () => {
    const txs = [tx({ type: "BUY", quantity: 5 }), tx({ type: "SELL", quantity: 5 })];
    expect(marketValue(100, txs)).toBe(0);
  });

  // Caso real: valor negativo gravado na valorização automática batia na
  // restrição "value >= 0" e entrava negativo nos totais do dashboard.
  it("mais vendido do que comprado (ex.: compra sem quantidade) dá null, nunca negativo", () => {
    const txs = [tx({ type: "BUY", quantity: null }), tx({ type: "SELL", quantity: 3 })];
    expect(marketValue(100, txs)).toBeNull();
  });

  it("com unidades negativas, os totais usam a valorização manual em vez de um valor negativo", () => {
    const ativo: AssetLedger = {
      id: "a",
      name: "ETF",
      category: "ETF",
      currency: "EUR",
      transactions: [tx({ type: "BUY", quantity: null, amount: 100 }), tx({ type: "SELL", quantity: 3, amount: 10 })],
      snapshots: [{ date: new Date("2026-01-02"), value: 120 }],
      livePrice: 50,
    };
    const [linha] = computeAssetPerformance([ativo], new Date("2026-02-01"));
    expect(linha?.currentValue).toBe(120);
  });
});

describe("netQuantity", () => {
  it("BUY soma, SELL subtrai", () => {
    const txs = [tx({ type: "BUY", quantity: 10 }), tx({ type: "SELL", quantity: 3 }), tx({ type: "BUY", quantity: 2 })];
    expect(netQuantity(txs)).toBe(9);
  });

  it("ignora transações sem quantidade (depósitos, comissões, dividendos...)", () => {
    const txs = [tx({ type: "BUY", quantity: 5 }), tx({ type: "FEE", quantity: null }), tx({ type: "DIVIDEND", quantity: null })];
    expect(netQuantity(txs)).toBe(5);
  });

  it("ignora transações depois de asOf", () => {
    const txs = [
      tx({ type: "BUY", quantity: 5, date: new Date("2026-01-01") }),
      tx({ type: "BUY", quantity: 3, date: new Date("2026-06-01") }),
    ];
    expect(netQuantity(txs, new Date("2026-03-01"))).toBe(5);
  });
});

describe("computeAssetFinancials", () => {
  it("currentValue e P/L ficam null sem nenhum snapshot nem cotação ao vivo", () => {
    const financials = computeAssetFinancials([tx({ amount: 100 })], []);
    expect(financials.currentValue).toBeNull();
    expect(financials.currentValueSource).toBeNull();
    expect(financials.unrealizedPL).toBeNull();
    expect(financials.totalReturn).toBeNull();
    expect(financials.netInvested).toBe(100);
  });

  it("calcula P/L e retorno total com snapshot e rendimento", () => {
    const financials = computeAssetFinancials(
      [tx({ type: "BUY", amount: 1000 }), tx({ type: "DIVIDEND", amount: 50 })],
      [{ date: new Date("2026-01-02"), value: 1200 }]
    );
    expect(financials.currentValue).toBe(1200);
    expect(financials.currentValueSource).toBe("manual");
    expect(financials.unrealizedPL).toBe(200);
    expect(financials.unrealizedPLPercent).toBeCloseTo(0.2);
    expect(financials.totalReturn).toBe(250); // 200 + 50 de dividendos
    expect(financials.totalReturnPercent).toBeCloseTo(0.25);
  });

  it("cotação ao vivo tem prioridade sobre a última valorização manual", () => {
    const financials = computeAssetFinancials(
      [tx({ type: "BUY", amount: 1000 })],
      [{ date: new Date("2026-01-02"), value: 1200 }],
      new Date(),
      1500
    );
    expect(financials.currentValue).toBe(1500);
    expect(financials.currentValueSource).toBe("live");
    expect(financials.unrealizedPL).toBe(500);
  });
});

describe("computeYtd", () => {
  it("ativo novo este ano (comprado e valorizado só dentro do ano): a % conta desde o primeiro movimento", () => {
    const asset: AssetLedger = {
      id: "a1",
      name: "ETF",
      category: "Ações",
      currency: "EUR",
      transactions: [{ type: "BUY", date: new Date("2026-02-01"), amount: 1000 }],
      snapshots: [{ date: new Date("2026-06-01"), value: 1100 }],
    };
    const ytd = computeYtd([asset], new Date("2026-08-01"));
    // O €1000 investido em fevereiro está dentro do próprio ano, por isso
    // já é capturado pelo netFlowYTD — não há cost basis "antes do ano" (é
    // zero). O capital médio (Modified Dietz) é os €1000 inteiros, porque o
    // período só começa na data da compra.
    expect(ytd.gainAmount).toBe(100); // 1100 (valor atual) - 1000 (entrada este ano)
    expect(ytd.gainPercent).toBeCloseTo(0.1, 10);
  });

  it("gainAmount inclui o cost basis pré-ano quando falta snapshot de arranque", () => {
    // Ativo comprado em 2025 (antes do ano corrente) mas só passou a ter
    // valorizações registadas já dentro de 2026 — sem o fallback ao cost
    // basis em V_start, os €1000 investidos em 2025 ficariam de fora tanto
    // de V_start (sem snapshot) como do netFlowYTD (fluxo é de 2025, não
    // deste ano), fazendo o ganho aparente ser o valor todo (€1100) em vez
    // do ganho real (€100).
    const asset: AssetLedger = {
      id: "a1",
      name: "ETF antigo",
      category: "Ações",
      currency: "EUR",
      transactions: [{ type: "BUY", date: new Date("2025-06-01"), amount: 1000 }],
      snapshots: [{ date: new Date("2026-06-01"), value: 1100 }],
    };
    const ytd = computeYtd([asset], new Date("2026-08-01"));
    expect(ytd.startValue).toBe(1000);
    expect(ytd.gainAmount).toBe(100);
    expect(ytd.gainPercent).toBeCloseTo(0.1);
  });

  it("carteira mista: o fallback de um ativo não é ofuscado pelo snapshot real de outro", () => {
    const comSnapshot: AssetLedger = {
      id: "a1",
      name: "Com snapshot",
      category: "X",
      currency: "EUR",
      transactions: [{ type: "BUY", date: new Date("2024-01-01"), amount: 500 }],
      snapshots: [
        { date: new Date("2025-12-31"), value: 500 },
        { date: new Date("2026-08-01"), value: 600 },
      ],
    };
    const semSnapshot: AssetLedger = {
      id: "a2",
      name: "Sem snapshot de arranque",
      category: "X",
      currency: "EUR",
      transactions: [{ type: "BUY", date: new Date("2025-06-01"), amount: 300 }],
      snapshots: [{ date: new Date("2026-06-01"), value: 330 }],
    };
    const ytd = computeYtd([comSnapshot, semSnapshot], new Date("2026-08-01"));
    // 500 (snapshot real) + 300 (fallback ao cost basis do outro ativo) — se
    // o fallback só se aplicasse quando NENHUM ativo tivesse snapshot, este
    // total ficaria em 500, perdendo os 300 do segundo ativo.
    expect(ytd.startValue).toBe(800);
    expect(ytd.endValue).toBe(930);
    expect(ytd.gainAmount).toBe(130); // (600-500) + (330-300)
  });

  it("gainAmount = (endValue - startValue - netFlow) + income", () => {
    const asset: AssetLedger = {
      id: "a1",
      name: "Depósito",
      category: "Depósitos",
      currency: "EUR",
      transactions: [
        { type: "DEPOSIT", date: new Date("2025-01-01"), amount: 5000 },
        { type: "INTEREST", date: new Date("2026-03-01"), amount: 100 },
      ],
      snapshots: [
        { date: new Date("2025-12-31"), value: 5000 },
        { date: new Date("2026-08-01"), value: 5100 },
      ],
    };
    const ytd = computeYtd([asset], new Date("2026-08-01"));
    expect(ytd.startValue).toBe(5000);
    expect(ytd.endValue).toBe(5100);
    expect(ytd.netFlow).toBe(0); // nenhum DEPOSIT/WITHDRAWAL dentro do ano
    expect(ytd.income).toBe(100);
    expect(ytd.gainAmount).toBe(200); // (5100-5000-0) + 100
  });

  it("ativo sem valor final conhecido (sem cotação ao vivo nem valorização) fica de fora — não conta como 'vale 0'", () => {
    // Regressão real: um ativo recém-criado (só com a transação de compra,
    // ainda sem cotação ao vivo bem-sucedida nem nenhuma valorização
    // manual) fazia endValue subir 0 mas startValue continuar a cair no
    // fallback do cost basis — o ganho aparecia quase igual a
    // "-investido", como se o ativo tivesse perdido tudo, quando na
    // verdade só ainda não se sabe quanto vale.
    const semValor: AssetLedger = {
      id: "novo",
      name: "ETF recém-criado",
      category: "ETFs",
      currency: "EUR",
      transactions: [{ type: "BUY", date: new Date("2026-02-01"), amount: 1000 }],
      snapshots: [],
      livePrice: null,
    };
    const comValor: AssetLedger = {
      id: "antigo",
      name: "Depósito",
      category: "Depósitos",
      currency: "EUR",
      transactions: [{ type: "DEPOSIT", date: new Date("2025-01-01"), amount: 500 }],
      snapshots: [
        { date: new Date("2025-12-31"), value: 500 },
        { date: new Date("2026-08-01"), value: 520 },
      ],
    };
    const ytd = computeYtd([semValor, comValor], new Date("2026-08-01"));
    expect(ytd.ativosSemValorFinal).toBe(1);
    // Só o ativo "comValor" entra — nem o cost basis nem os fluxos do "semValor".
    expect(ytd.startValue).toBe(500);
    expect(ytd.endValue).toBe(520);
    expect(ytd.gainAmount).toBe(20);
    expect(ytd.gainPercent).toBeCloseTo(0.04);
  });

  it("usa a cotação ao vivo (livePrice × unidades) como V_end quando disponível", () => {
    const asset: AssetLedger = {
      id: "a1",
      name: "Bitcoin",
      category: "Cripto",
      currency: "EUR",
      transactions: [{ type: "BUY", date: new Date("2025-06-01"), amount: 1000, quantity: 1 }],
      snapshots: [{ date: new Date("2025-12-31"), value: 1000 }],
      livePrice: 1300,
    };
    const ytd = computeYtd([asset], new Date("2026-08-01"));
    expect(ytd.endValue).toBe(1300); // 1300 × 1 unidade, não o snapshot antigo
    expect(ytd.gainAmount).toBe(300);
    expect(ytd.ativosSemValorFinal).toBe(0);
  });
});

describe("computeAllocation", () => {
  it("agrupa por categoria, ignora valores <= 0 e ordena por valor desc", () => {
    const allocation = computeAllocation([
      { category: "Ações", currentValue: 300 },
      { category: "Cripto", currentValue: 100 },
      { category: "Ações", currentValue: 200 },
      { category: "Sem valor", currentValue: null },
      { category: "Zero", currentValue: 0 },
    ]);
    expect(allocation).toEqual([
      { category: "Ações", value: 500, pct: 500 / 600 },
      { category: "Cripto", value: 100, pct: 100 / 600 },
    ]);
  });
});

describe("computePortfolioTimeSeries", () => {
  it("faz forward-fill do último valor conhecido de cada ativo, por data", () => {
    const assets: AssetLedger[] = [
      {
        id: "a1",
        name: "A",
        category: "X",
        currency: "EUR",
        transactions: [{ type: "BUY", date: new Date("2026-01-01"), amount: 100 }],
        snapshots: [{ date: new Date("2026-01-01"), value: 100 }],
      },
      {
        id: "a2",
        name: "B",
        category: "X",
        currency: "EUR",
        transactions: [{ type: "BUY", date: new Date("2026-02-01"), amount: 50 }],
        snapshots: [{ date: new Date("2026-02-01"), value: 60 }],
      },
    ];
    const series = computePortfolioTimeSeries(assets);
    expect(series).toHaveLength(2);
    // Na segunda data, o valor de "a1" é reportado com forward-fill (100).
    expect(series[1]).toEqual({ date: "2026-02-01", value: 160, invested: 150 });
  });
});

describe("computeTrendContext", () => {
  it("devolve null com menos de 2 pontos", () => {
    expect(computeTrendContext([{ date: "2026-06-01", value: 100 }])).toBeNull();
  });

  it("null quando a janela de meses fica sem pontos suficientes", () => {
    const series = [
      { date: "2020-01-01", value: 50 },
      { date: "2026-06-01", value: 100 },
    ];
    expect(computeTrendContext(series, 6)).toBeNull();
  });

  it("acima da média quando o último ponto é maior que a média da janela", () => {
    const series = [
      { date: "2026-01-01", value: 100 },
      { date: "2026-02-01", value: 100 },
      { date: "2026-03-01", value: 100 },
      { date: "2026-04-01", value: 130 },
    ];
    const resultado = computeTrendContext(series, 6);
    expect(resultado?.direction).toBe("up");
    expect(resultado?.percentVsAverage).toBeCloseTo((130 - 107.5) / 107.5);
  });

  it("abaixo da média quando o último ponto é menor que a média da janela", () => {
    const series = [
      { date: "2026-01-01", value: 100 },
      { date: "2026-02-01", value: 100 },
      { date: "2026-03-01", value: 70 },
    ];
    const resultado = computeTrendContext(series, 6);
    expect(resultado?.direction).toBe("down");
  });
});

describe("computeAssetPerformance", () => {
  it("ordena por P/L % desc, com ativos sem valorização (null) no fim", () => {
    const assets: AssetLedger[] = [
      {
        id: "sem-valorizacao",
        name: "Novo",
        category: "X",
        currency: "EUR",
        transactions: [{ type: "BUY", date: new Date("2026-01-01"), amount: 100 }],
        snapshots: [],
      },
      {
        id: "pior",
        name: "Pior",
        category: "X",
        currency: "EUR",
        transactions: [{ type: "BUY", date: new Date("2026-01-01"), amount: 100 }],
        snapshots: [{ date: new Date("2026-01-02"), value: 90 }],
      },
      {
        id: "melhor",
        name: "Melhor",
        category: "X",
        currency: "EUR",
        transactions: [{ type: "BUY", date: new Date("2026-01-01"), amount: 100 }],
        snapshots: [{ date: new Date("2026-01-02"), value: 150 }],
      },
    ];
    const performance = computeAssetPerformance(assets);
    expect(performance.map((p) => p.id)).toEqual(["melhor", "pior", "sem-valorizacao"]);
  });
});

function performanceRow(over: Partial<AssetPerformanceRow>): AssetPerformanceRow {
  const invested = over.netInvested ?? 100;
  return {
    costBasis: invested,
    grossInvested: invested,
    realizedPL: 0,
    id: "a",
    name: "Ativo",
    category: "X",
    currency: "EUR",
    netInvested: 100,
    currentValue: 110,
    currentValueSource: "manual",
    unrealizedPL: 10,
    unrealizedPLPercent: 0.1,
    incomeReceived: 0,
    totalReturn: 10,
    totalReturnPercent: 0.1,
    ...over,
  };
}

describe("computePortfolioTotals", () => {
  it("soma normalmente quando todos os ativos têm valor conhecido", () => {
    const totals = computePortfolioTotals([
      performanceRow({ id: "a1", netInvested: 100, currentValue: 120, incomeReceived: 5 }),
      performanceRow({ id: "a2", netInvested: 200, currentValue: 210, incomeReceived: 0 }),
    ]);
    expect(totals.totalValue).toBe(330);
    expect(totals.investedComValorConhecido).toBe(300);
    expect(totals.totalIncome).toBe(5);
    expect(totals.sinceInceptionGain).toBe(35); // (330 - 300) + 5
    expect(totals.ativosSemValor).toBe(0);
  });

  it("ativo sem valor conhecido fica de fora de totalValue/ganho — não conta como 'vale 0'", () => {
    // Regressão real: antes disto, um ativo currentValue=null contribuía 0
    // para totalValue mas o seu netInvested continuava a entrar no total
    // investido usado no ganho — fazia "Ganho desde o início" aparecer
    // quase igual a "-Total investido" assim que um ativo era criado sem
    // ainda ter cotação/valorização nenhuma, como se tivesse perdido tudo.
    const totals = computePortfolioTotals([
      performanceRow({ id: "com-valor", netInvested: 300, currentValue: 330, incomeReceived: 10 }),
      performanceRow({
        id: "sem-valor",
        netInvested: 1000,
        currentValue: null,
        currentValueSource: null,
        unrealizedPL: null,
        unrealizedPLPercent: null,
        totalReturn: null,
        totalReturnPercent: null,
        incomeReceived: 0,
      }),
    ]);
    expect(totals.ativosSemValor).toBe(1);
    expect(totals.totalValue).toBe(330); // só o ativo com valor conhecido
    expect(totals.investedComValorConhecido).toBe(300); // não os 1000 do ativo sem valor
    expect(totals.sinceInceptionGain).toBe(40); // (330-300)+10 — nunca -1000 e picos
    expect(totals.totalIncome).toBe(10); // rendimento é sempre um facto conhecido
  });
});

const d = (texto: string) => new Date(texto);

function ledger(over: Partial<AssetLedger>): AssetLedger {
  return { id: "a", name: "A", category: "X", currency: "EUR", transactions: [], snapshots: [], ...over };
}

describe("computeCostBasis", () => {
  it("venda com quantidades: sai a parte proporcional do custo, o resto é ganho realizado", () => {
    const custo = computeCostBasis([
      { type: "BUY", date: d("2025-01-01"), amount: 1000, quantity: 10 },
      { type: "SELL", date: d("2025-06-01"), amount: 900, quantity: 6 },
    ]);
    expect(custo.costBasis).toBeCloseTo(400, 10);
    expect(custo.realizedPL).toBeCloseTo(300, 10);
    expect(custo.grossInvested).toBe(1000);
  });

  it("venda parcial sem quantidades usa a valorização mais próxima — regressão do +500%", () => {
    const financials = computeAssetFinancials(
      [
        { type: "BUY", date: d("2025-01-01"), amount: 1000 },
        { type: "SELL", date: d("2025-06-01"), amount: 900 },
      ],
      [{ date: d("2025-07-01"), value: 600 }],
      d("2026-01-01")
    );
    expect(financials.costBasis).toBeCloseTo(400, 10); // vendeu 900 de 1500 = 60%
    expect(financials.unrealizedPLPercent).toBeCloseTo(0.5, 10);
    expect(financials.totalReturn).toBeCloseTo(500, 10);
    expect(financials.totalReturnPercent).toBeCloseTo(0.5, 10);
  });

  it("vender tudo com lucro deixa custo zero, nunca negativo", () => {
    const custo = computeCostBasis([
      { type: "BUY", date: d("2025-01-01"), amount: 1000, quantity: 10 },
      { type: "SELL", date: d("2025-06-01"), amount: 1400, quantity: 10 },
    ]);
    expect(custo.costBasis).toBe(0);
    expect(custo.realizedPL).toBe(400);
  });

  it("sem quantidades nem valorizações, recupera primeiro o custo", () => {
    const custo = computeCostBasis([
      { type: "DEPOSIT", date: d("2025-01-01"), amount: 1000 },
      { type: "WITHDRAWAL", date: d("2025-06-01"), amount: 1100 },
    ]);
    expect(custo).toEqual({ costBasis: 0, realizedPL: 100, grossInvested: 1000 });
  });

  it("netInvested = costBasis − realizedPL, com vendas e recompras", () => {
    const f = computeAssetFinancials(
      [
        { type: "BUY", date: d("2025-01-01"), amount: 1000, quantity: 10 },
        { type: "SELL", date: d("2025-02-01"), amount: 700, quantity: 5 },
        { type: "BUY", date: d("2025-03-01"), amount: 300, quantity: 2 },
        { type: "FEE", date: d("2025-03-01"), amount: 5 },
      ],
      []
    );
    expect(f.costBasis - f.realizedPL).toBeCloseTo(f.netInvested, 10);
  });
});

describe("manualValue", () => {
  it("um reforço depois da última valorização soma ao valor — não é uma perda", () => {
    const transactions: TxLite[] = [
      { type: "BUY", date: d("2025-01-01"), amount: 1000 },
      { type: "BUY", date: d("2025-03-01"), amount: 500 },
      { type: "FEE", date: d("2025-03-01"), amount: 2 },
    ];
    expect(manualValue(transactions, [{ date: d("2025-02-01"), value: 1100 }], d("2025-04-01"))).toBe(1600);
  });

  it("movimento do próprio dia da valorização já está incluído nela", () => {
    expect(
      manualValue([{ type: "BUY", date: d("2025-02-01"), amount: 500 }], [{ date: d("2025-02-01"), value: 510 }], d("2025-04-01"))
    ).toBe(510);
  });
});

describe("computeYtd — percentagem", () => {
  it("um reforço grande não infla a percentagem (dava +100%)", () => {
    const ytd = computeYtd(
      [
        ledger({
          transactions: [
            { type: "BUY", date: d("2025-01-01"), amount: 1000 },
            { type: "BUY", date: d("2026-01-10"), amount: 9000 },
          ],
          snapshots: [
            { date: d("2025-12-31"), value: 1000 },
            { date: d("2026-12-01"), value: 11000 },
          ],
        }),
      ],
      d("2026-12-20")
    );
    expect(ytd.gainAmount).toBe(1000);
    expect(ytd.gainPercent).toBeGreaterThan(0.1);
    expect(ytd.gainPercent).toBeLessThan(0.105);
  });
});

describe("computePortfolioTimeSeries — ativos avaliados mais tarde", () => {
  it("entram ao custo até à primeira valorização, sem queda falsa", () => {
    const compra: TxLite = { type: "BUY", date: d("2025-01-01"), amount: 1000 };
    const serie = computePortfolioTimeSeries([
      ledger({ id: "a", transactions: [compra], snapshots: [{ date: d("2025-01-02"), value: 1000 }] }),
      ledger({ id: "b", transactions: [compra], snapshots: [{ date: d("2025-03-01"), value: 1000 }] }),
      ledger({ id: "nunca-avaliado", transactions: [compra] }),
    ]);
    expect(serie.map((p) => [p.value, p.invested])).toEqual([
      [2000, 2000],
      [2000, 2000],
    ]);
  });

  it("com asOf, o último ponto é o valor atual (cotação ao vivo)", () => {
    const serie = computePortfolioTimeSeries(
      [
        ledger({
          transactions: [{ type: "BUY", date: d("2025-01-01"), amount: 1000, quantity: 10 }],
          snapshots: [{ date: d("2025-02-01"), value: 1000 }],
          livePrice: 120,
        }),
      ],
      d("2025-03-01")
    );
    expect(serie.at(-1)).toEqual({ date: "2025-03-01", value: 1200, invested: 1000 });
  });
});

describe("computeXirr", () => {
  it("1000 € que valem 1100 € um ano depois = 10%", () => {
    const ativo = ledger({
      transactions: [{ type: "BUY", date: d("2025-01-01"), amount: 1000 }],
      snapshots: [{ date: d("2026-01-01"), value: 1100 }],
    });
    expect(computeXirr([ativo], d("2026-01-01"))).toBeCloseTo(0.1, 6);
  });

  it("perdas dão taxa negativa; dividendos contam", () => {
    const base = { transactions: [{ type: "BUY" as const, date: d("2025-01-01"), amount: 1000 }], snapshots: [{ date: d("2026-01-01"), value: 900 }] };
    expect(computeXirr([ledger(base)], d("2026-01-01"))).toBeCloseTo(-0.1, 6);
    const comDividendo = ledger({
      ...base,
      transactions: [...base.transactions, { type: "DIVIDEND", date: d("2026-01-01"), amount: 150 }],
    });
    expect(computeXirr([comDividendo], d("2026-01-01"))).toBeCloseTo(0.05, 6);
  });

  it("null com menos de 90 dias, e sem valor conhecido", () => {
    const transactions: TxLite[] = [{ type: "BUY", date: d("2025-01-01"), amount: 1000 }];
    expect(computeXirr([ledger({ transactions, snapshots: [{ date: d("2025-01-10"), value: 1050 }] })], d("2025-01-10"))).toBeNull();
    expect(computeXirr([ledger({ transactions })], d("2026-01-01"))).toBeNull();
  });
});

describe("computeRealGain", () => {
  const indice = (data: Date) => (data < d("2025-01-01") ? null : data < d("2026-01-01") ? 100 : 110);

  it("acompanhar exatamente a inflação é ganho real zero", () => {
    const ativo = ledger({
      transactions: [{ type: "BUY", date: d("2025-01-01"), amount: 1000 }],
      snapshots: [{ date: d("2026-01-01"), value: 1100 }],
    });
    expect(computeRealGain([ativo], indice, d("2026-02-01"))!.amount).toBeCloseTo(0, 8);
  });

  it("um reforço recente não leva a inflação antiga", () => {
    const ativo = ledger({
      transactions: [{ type: "BUY", date: d("2026-01-15"), amount: 1000 }],
      snapshots: [{ date: d("2026-02-01"), value: 1000 }],
    });
    expect(computeRealGain([ativo], indice, d("2026-02-01"))).toEqual({ amount: 0, percent: 0 });
  });

  it("null sem índice para a data de algum movimento", () => {
    const ativo = ledger({
      transactions: [{ type: "BUY", date: d("2020-01-01"), amount: 1000 }],
      snapshots: [{ date: d("2026-01-01"), value: 1000 }],
    });
    expect(computeRealGain([ativo], indice, d("2026-02-01"))).toBeNull();
  });
});

describe("computeDrawdown", () => {
  it("mede a queda desde o pico", () => {
    const ativo = ledger({
      transactions: [{ type: "BUY", date: d("2025-01-01"), amount: 1000 }],
      snapshots: [
        { date: d("2025-01-01"), value: 1000 },
        { date: d("2025-02-01"), value: 1200 },
        { date: d("2025-03-01"), value: 900 },
        { date: d("2025-04-01"), value: 1080 },
      ],
    });
    const queda = computeDrawdown([ativo], computePortfolioTimeSeries([ativo]), d("2025-04-01"))!;
    expect(queda.max).toBeCloseTo(-0.25, 10);
    expect(queda.current).toBeCloseTo(-0.1, 10);
  });

  it("um levantamento não é uma queda", () => {
    const ativo = ledger({
      transactions: [
        { type: "DEPOSIT", date: d("2025-01-01"), amount: 1000 },
        { type: "WITHDRAWAL", date: d("2025-02-01"), amount: 600 },
      ],
      snapshots: [
        { date: d("2025-01-01"), value: 1000 },
        { date: d("2025-03-01"), value: 400 },
      ],
    });
    expect(computeDrawdown([ativo], computePortfolioTimeSeries([ativo]), d("2025-03-01"))).toEqual({ max: 0, current: 0 });
  });
});

describe("composição e rendimento", () => {
  it("computeConcentration devolve o maior ativo e ignora os sem valor", () => {
    const linhas = [
      performanceRow({ id: "a", currentValue: 750 }),
      performanceRow({ id: "b", currentValue: 250 }),
      performanceRow({ id: "c", currentValue: null }),
    ];
    expect(computeConcentration(linhas)).toEqual({ id: "a", name: "Ativo", share: 0.75 });
    expect(computeConcentration([])).toBeNull();
  });

  it("computeTrailingIncome conta só os últimos 12 meses", () => {
    const ativo = ledger({
      transactions: [
        { type: "BUY", date: d("2024-01-01"), amount: 1000 },
        { type: "DIVIDEND", date: d("2024-06-01"), amount: 99 },
        { type: "INTEREST", date: d("2025-12-01"), amount: 40 },
      ],
      snapshots: [{ date: d("2025-12-31"), value: 1000 }],
    });
    expect(computeTrailingIncome([ativo], d("2026-01-01"))).toEqual({ amount: 40, yield: 0.04 });
  });

  it("computeReserves soma por finalidade e usa o custo quando não há valor", () => {
    expect(
      computeReserves([
        { purpose: "emergency_fund", currentValue: null, costBasis: 300 },
        { purpose: "savings", currentValue: 200, costBasis: 100 },
        { purpose: null, currentValue: 500, costBasis: 400 },
      ])
    ).toEqual({ emergencyFund: 300, savings: 200, total: 500, share: 0.5 });
  });
});
