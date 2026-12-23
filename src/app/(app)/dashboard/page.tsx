import Link from "next/link";
import { formatCurrency, formatPercent } from "@/lib/format";
import { PortfolioStoryCard, type StoryData } from "@/components/PortfolioStory";
import { getDashboardData, getPoderDeCompra } from "@/lib/data";
import { KpiCard } from "@/components/KpiCard";
import { AllocationDonutChart } from "@/components/AllocationDonutChart";
import { PortfolioValueChart } from "@/components/PortfolioValueChart";
import { AssetPerformanceTable } from "@/components/AssetPerformanceTable";
import { RecentTransactionsList } from "@/components/RecentTransactionsList";
import { PoderDeCompraCard } from "@/components/PoderDeCompraCard";

export const dynamic = "force-dynamic";

function Card({
  title,
  action,
  children,
  atraso = 0,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  /** Atraso (ms) da animação de entrada — para as secções aparecerem em cascata, não todas de repente. */
  atraso?: number;
}) {
  return (
    <section
      className="animate-entrada rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 transition-colors duration-200 hover:border-[var(--accent)]/30 sm:p-5"
      style={{ animationDelay: `${atraso}ms` }}
    >
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export default async function DashboardPage() {
  // Arranca já, em paralelo com getDashboardData: as duas partilham a
  // mesma leitura de ativos e as mesmas cotações (React.cache, ver
  // src/lib/data.ts), por isso correr em paralelo não duplica queries —
  // só deixa de esperar pela inflação (BPstat) depois de tudo o resto.
  // O .catch fica ligado de imediato para uma falha nunca ficar como
  // rejeição por tratar, mesmo quando a página sai mais cedo (sem ativos,
  // ou BD em baixo). A API do BPstat já nunca lança (ver
  // bpstatInflationProvider.ts) — isto só apanha uma falha genuína a ler os
  // ativos, que não deve derrubar o resto do dashboard por causa de um
  // cartão só.
  const poderDeCompraPromessa = getPoderDeCompra().catch((erro) => {
    console.error("[dashboard] falha a calcular o poder de compra:", erro);
    return { ativos: [], ganhoReal: null, taxaAnualInflacao: null, dataUltimoIndice: null };
  });

  let data;
  try {
    data = await getDashboardData();
  } catch {
    return (
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-sm text-[var(--text-secondary)]">
        <p className="font-medium text-[var(--text-primary)]">Não foi possível ligar à base de dados.</p>
        <p className="mt-1">
          Confirma o <code className="rounded bg-[var(--background)] px-1 py-0.5">NEXT_PUBLIC_SUPABASE_URL</code>,{" "}
          <code className="rounded bg-[var(--background)] px-1 py-0.5">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> e{" "}
          <code className="rounded bg-[var(--background)] px-1 py-0.5">SUPABASE_SERVICE_ROLE_KEY</code> no ficheiro{" "}
          <code className="rounded bg-[var(--background)] px-1 py-0.5">.env</code>.
        </p>
      </div>
    );
  }

  if (!data.hasAssets) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-16 text-center">
        <p className="text-sm font-medium text-[var(--text-primary)]">Ainda não tens ativos registados.</p>
        <p className="max-w-sm text-sm text-[var(--text-secondary)]">
          Começa por criar o primeiro ativo do portefólio — depois adiciona as transações e as valorizações.
        </p>
        <Link
          href="/assets/new"
          className="mt-2 rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-foreground)] hover:opacity-90"
        >
          Criar o primeiro ativo
        </Link>
      </div>
    );
  }

  const { kpis, trends, context, health } = data;
  const poderDeCompra = await poderDeCompraPromessa;
  const { ganhoReal } = poderDeCompra;
  const ano = new Date().getFullYear();
  const melhor = data.topPerformers[0];

  const revista: StoryData = {
    valorTotal: kpis.totalValue,
    investido: kpis.totalInvested,
    ativos: data.performance.length,
    ganho: {
      total: kpis.sinceInceptionGain,
      percent: kpis.sinceInceptionGainPercent,
      emAberto: kpis.unrealizedPL,
      realizado: kpis.realizedPL,
      rendimento: kpis.totalIncome,
    },
    ano: { ano, valor: kpis.ytdGainAmount, percent: kpis.ytdGainPercent },
    xirr: kpis.xirr,
    ganhoReal,
    melhor: melhor ? { nome: melhor.name, categoria: melhor.category, percent: melhor.unrealizedPLPercent! } : null,
    alocacao: data.allocation.slice(0, 4),
    rendimento12m: health.trailingIncome,
  };

  return (
    <div className="flex flex-col gap-6">
      {data.ativosSemValor > 0 ? (
        <div className="rounded-2xl border border-[var(--delta-bad)]/30 bg-[var(--delta-bad)]/10 px-4 py-3 text-sm text-[var(--text-primary)]">
          <span className="font-medium">
            {data.ativosSemValor} ativo{data.ativosSemValor > 1 ? "s" : ""} sem valor atual conhecido
          </span>{" "}
          — totais parciais (Valor total, Ganho) até teres uma cotação ao vivo ou uma valorização manual para{" "}
          {data.ativosSemValor > 1 ? "eles" : "ele"}. Confirma em cada ativo se a cotação automática está a
          funcionar (Editar → Cotação automática), ou adiciona uma valorização manual.
        </div>
      ) : null}
      {data.outrasMoedas.length > 0 ? (
        <div className="rounded-2xl border border-[var(--status-warning)]/40 bg-[var(--status-warning)]/10 px-4 py-3 text-sm text-[var(--text-primary)]">
          <span className="font-medium">Tens ativos em {data.outrasMoedas.join(", ")}.</span> Os totais somam os
          montantes sem câmbio, como se fossem euros — lê-os como aproximados.
        </div>
      ) : null}

      <PortfolioStoryCard data={revista} />

      <section aria-label="Desempenho" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <KpiCard label="Valor total" value={kpis.totalValue} sparkline={trends.totalValue} context={context.totalValue} />
        <KpiCard
          label="Total investido"
          value={kpis.totalInvested}
          sparkline={trends.totalInvested}
          context="Custo do que ainda deténs"
          atraso={50}
        />
        <KpiCard
          label="Ganho desde o início"
          value={kpis.sinceInceptionGain}
          signed
          deltaPercent={kpis.sinceInceptionGainPercent}
          sparkline={trends.sinceInceptionGain}
          context={`Em aberto ${formatCurrency(kpis.unrealizedPL)} · fechado ${formatCurrency(kpis.realizedPL)}, mais dividendos e juros`}
          atraso={100}
        />
        <KpiCard
          label={`Ganho em ${ano}`}
          value={kpis.ytdGainAmount}
          signed
          deltaPercent={kpis.ytdGainPercent}
          sparkline={trends.ytdGain}
          context="Percentagem sobre o capital médio investido este ano"
          atraso={150}
        />
        <KpiCard
          label="Rentabilidade anual"
          value={kpis.xirr}
          format="percentagem"
          signed
          context={
            kpis.xirr === null
              ? "Aparece com 90 dias de histórico"
              : "Taxa por ano (XIRR), contando a data de cada movimento"
          }
          atraso={200}
        />
        <KpiCard
          label="Ganho acima da inflação"
          value={ganhoReal?.amount ?? null}
          signed
          deltaPercent={ganhoReal?.percent}
          context={ganhoReal ? "Em euros de hoje" : "Sem índice de preços para todas as datas"}
          atraso={250}
        />
      </section>

      <section aria-label="Saúde da carteira" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Rendimento em 12 meses"
          value={health.trailingIncome.amount}
          context={
            health.trailingIncome.yield !== null
              ? `${formatPercent(health.trailingIncome.yield)} do valor atual · desde sempre ${formatCurrency(kpis.totalIncome)}`
              : undefined
          }
          atraso={300}
        />
        <KpiCard
          label="Maior ativo"
          value={health.concentration?.share ?? null}
          format="percentagem"
          context={health.concentration ? `${health.concentration.name} — peso no portefólio` : "Sem ativos avaliados"}
          atraso={350}
        />
        <KpiCard
          label="Queda máxima"
          value={health.drawdown?.max ?? null}
          format="percentagem"
          context={
            health.drawdown === null
              ? "Precisa de duas valorizações"
              : health.drawdown.current < -0.0005
                ? `Hoje a ${formatPercent(-health.drawdown.current)} do pico, sem contar reforços`
                : "Hoje no pico, sem contar reforços"
          }
          atraso={400}
        />
        <KpiCard
          label="Emergência e poupança"
          value={health.reserves.total}
          context={
            health.reserves.total > 0
              ? `${formatPercent(health.reserves.share)} do portefólio · emergência ${formatCurrency(health.reserves.emergencyFund)}`
              : "Marca a finalidade em Editar ativo"
          }
          atraso={450}
        />
      </section>

      <Card title="Valor do portefólio ao longo do tempo" atraso={530}>
        <PortfolioValueChart data={data.timeSeries} />
      </Card>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <Card title="Desempenho por ativo" atraso={560}>
            <AssetPerformanceTable rows={data.performance} />
          </Card>
        </div>
        <Card title="Alocação por categoria" atraso={590}>
          <AllocationDonutChart data={data.allocation} />
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <Card title="Últimos movimentos" atraso={620} action={
            <Link href="/transactions" className="text-sm text-[var(--accent)] hover:underline">
              Ver tudo
            </Link>
          }>
            <RecentTransactionsList transactions={data.recentTransactions} />
          </Card>
        </div>
        <Card title="Melhores / piores desempenhos" atraso={650}>
          <div className="flex flex-col gap-4">
            <div>
              <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-[var(--text-muted)]">
                Melhores
              </p>
              <ul className="flex flex-col gap-1.5 text-sm">
                {data.topPerformers.length === 0 && <li className="text-[var(--text-muted)]">Nenhum ativo a ganhar.</li>}
                {data.topPerformers.map((row) => (
                  <li key={row.id} className="flex items-center justify-between">
                    <Link href={`/assets/${row.id}`} className="text-[var(--text-primary)] hover:underline">
                      {row.name}
                    </Link>
                    <span style={{ color: "var(--delta-good)" }} className="font-medium">
                      +{formatPercent(row.unrealizedPLPercent!)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-[var(--text-muted)]">
                Piores
              </p>
              <ul className="flex flex-col gap-1.5 text-sm">
                {data.bottomPerformers.length === 0 && <li className="text-[var(--text-muted)]">Nenhum ativo a perder.</li>}
                {data.bottomPerformers.map((row) => (
                  <li key={row.id} className="flex items-center justify-between">
                    <Link href={`/assets/${row.id}`} className="text-[var(--text-primary)] hover:underline">
                      {row.name}
                    </Link>
                    <span style={{ color: "var(--delta-bad)" }} className="font-medium">
                      {formatPercent(row.unrealizedPLPercent!)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Card>
      </div>

      <Card title="Poder de compra vs. inflação" atraso={680}>
        <PoderDeCompraCard dados={poderDeCompra} />
      </Card>
    </div>
  );
}
