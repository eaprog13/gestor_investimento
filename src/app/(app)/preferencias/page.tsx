import { PressableLink } from "@/components/ui/pressable";
import { ChevronRight, Users } from "lucide-react";
import { getCurrentProfile } from "@/lib/data";
import { ThemePicker } from "@/components/ThemePicker";
import { ColorSchemePicker } from "@/components/ColorSchemePicker";
import { resolveTheme } from "@/lib/theme";
import { resolveColorScheme } from "@/lib/colorScheme";

export const dynamic = "force-dynamic";

export default async function PreferenciasPage() {
  // Sessão já garantida pelo layout; o perfil vem da mesma leitura (cache).
  const perfil = await getCurrentProfile();
  const tema = resolveTheme(perfil?.theme ?? "");
  const colorScheme = resolveColorScheme(perfil?.colorScheme ?? "");

  return (
    <div className="flex flex-col gap-6">
      <div className="animate-entrada">
        <h1 className="text-lg font-semibold">Preferências</h1>
        <p className="mt-1 max-w-xl text-sm text-foreground-muted">
          A aparência só afeta a tua sessão — cada membro da família pode escolher a sua.
        </p>
      </div>

      <section className="animate-entrada rounded-2xl border border-border bg-surface p-4 sm:p-5" style={{ animationDelay: "60ms" }}>
        <h2 className="mb-4 text-sm font-semibold">Cor de destaque</h2>
        <ThemePicker current={tema.id} />
      </section>

      <section className="animate-entrada rounded-2xl border border-border bg-surface p-4 sm:p-5" style={{ animationDelay: "120ms" }}>
        <h2 className="mb-1 text-sm font-semibold">Modo de cor</h2>
        <p className="mb-4 text-xs text-foreground-muted">
          “Sistema” segue o que tens definido no telemóvel/computador. Escolhe “Claro” ou “Escuro” para fixar,
          independentemente disso.
        </p>
        <ColorSchemePicker current={colorScheme} />
      </section>

      {/* a entrada anima o invólucro, não o cartão: os dois disputavam o
          transform (o do cartão é da mola/subida do Motion) */}
      <div className="animate-entrada" style={{ animationDelay: "180ms" }}>
        <PressableLink
          href="/settings/users"
          lift
          className="cartao-vivo group flex items-center gap-3 rounded-2xl border border-border bg-surface p-4 sm:p-5"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-muted text-foreground-muted">
            <Users size={18} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">Utilizadores da família</span>
            <span className="block text-xs text-foreground-muted">Ver quem tem acesso e mudar nomes.</span>
          </span>
          <ChevronRight size={16} className="shrink-0 text-foreground-muted transition-transform group-hover:translate-x-0.5" />
        </PressableLink>
      </div>
    </div>
  );
}
