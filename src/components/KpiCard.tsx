import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { formatCurrency, formatPercent } from "@/lib/format";
import { Sparkline } from "@/components/Sparkline";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import { TiltCard } from "@/components/motion/TiltCard";

type KpiCardProps = {
  label: string;
  /** null = não se sabe (mostra "—", nunca 0). Fração quando format="percentagem". */
  value: number | null;
  format?: "moeda" | "percentagem";
  currency?: string;
  /** O próprio valor é um ganho/perda: leva sinal e cor. */
  signed?: boolean;
  deltaAmount?: number | null;
  deltaPercent?: number | null;
  /** Atraso (ms) da animação de entrada — para os cartões aparecerem em cascata, não todos de repente. */
  atraso?: number;
  /** Tendência recente — omitido quando não há histórico suficiente. */
  sparkline?: number[];
  /** O que o número quer dizer, ou como se compara com o histórico. */
  context?: string;
};

const cor = (valor: number) => (valor >= 0 ? "var(--delta-good)" : "var(--delta-bad)");

export function KpiCard({
  label,
  value,
  format = "moeda",
  currency = "EUR",
  signed = false,
  deltaAmount,
  deltaPercent,
  atraso = 0,
  sparkline,
  context,
}: KpiCardProps) {
  const delta = value === null ? null : (deltaAmount ?? deltaPercent ?? null);
  const Seta = (delta ?? 0) >= 0 ? ArrowUpRight : ArrowDownRight;
  const sinal = (delta ?? 0) > 0 ? "+" : "";

  return (
    // a entrada anima o invólucro, não o cartão: os dois disputavam o transform
    <div className="animate-entrada min-w-0" style={{ animationDelay: `${atraso}ms` }}>
      <TiltCard className="cartao-vivo flex flex-col gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="relative flex items-start justify-between gap-2">
          <span className="text-sm text-[var(--text-secondary)]">{label}</span>
          {sparkline && sparkline.length >= 2 && (
            <Sparkline data={sparkline} color={cor(sparkline[sparkline.length - 1]! - sparkline[0]!)} />
          )}
        </div>
        <span
          className="relative text-2xl font-semibold tracking-tight tabular-nums text-[var(--text-primary)]"
          style={signed && value ? { color: cor(value) } : undefined}
        >
          {value === null ? "—" : <AnimatedNumber value={value} format={format} currency={currency} signed={signed} />}
        </span>
        {delta !== null && (
          <span className="relative flex items-center gap-1 text-sm font-medium" style={{ color: cor(delta) }}>
            <Seta size={16} aria-hidden />
            {deltaAmount != null && `${sinal}${formatCurrency(deltaAmount, currency)}`}
            {deltaPercent != null &&
              (deltaAmount != null ? ` (${sinal}${formatPercent(deltaPercent)})` : `${sinal}${formatPercent(deltaPercent)}`)}
          </span>
        )}
        {context && <p className="relative text-xs text-[var(--text-muted)]">{context}</p>}
      </TiltCard>
    </div>
  );
}
