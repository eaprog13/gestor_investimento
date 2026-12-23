"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import * as m from "motion/react-m";
import { LayoutDashboard, Palette, Plus, Receipt, Wallet } from "lucide-react";
import { LogoutButton } from "@/components/LogoutButton";
import { Logo } from "@/components/Logo";
import { MOLA, PressableLink } from "@/components/ui/pressable";
import { cn } from "@/lib/utils";

// Ordem = ordem no ecrã: decide a direção da transição entre páginas
// (separador à direita → a página nova vem da direita). "Utilizadores"
// (raramente usado) vive dentro de Preferências — ver isActive.
const LINKS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/assets", label: "Ativos", icon: Wallet },
  { href: "/transactions", label: "Livro-razão", icon: Receipt },
  { href: "/preferencias", label: "Preferências", icon: Palette },
];

function isActive(pathname: string, href: string) {
  if (href === "/preferencias" && pathname.startsWith("/settings")) return true;
  return pathname === href || pathname.startsWith(`${href}/`);
}

function direcao(atual: number, destino: number): string[] | undefined {
  if (atual < 0 || destino === atual) return undefined;
  return [destino > atual ? "nav-forward" : "nav-back"];
}

/**
 * Traço por baixo do link enquanto a página dele carrega — confirma o
 * clique logo, antes ainda de o esqueleto (loading.tsx) chegar. Sempre
 * presente (só muda a opacidade), para não mexer no layout.
 */
function IndicadorPendente() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent transition-opacity duration-150",
        pending ? "animate-pulse opacity-100" : "opacity-0",
      )}
    />
  );
}

/**
 * Dois menus, um por tamanho de ecrã: separadores no cabeçalho a partir de
 * "md"; no telemóvel, barra fixa em baixo, ao alcance do polegar, com um
 * "+" ao centro para registar um movimento. O fundo do separador ativo
 * desliza de um para o outro (layoutId do Motion — o layout não desmonta
 * entre páginas).
 */
export function Nav({ userName }: { userName: string }) {
  const pathname = usePathname();
  const atual = LINKS.findIndex(({ href }) => isActive(pathname, href));

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-border bg-surface/90 backdrop-blur">
        {/* "1fr auto 1fr": o menu fica realmente centrado, seja qual for a
            largura do logótipo e das ações dos lados. */}
        <div className="mx-auto grid max-w-6xl grid-cols-[1fr_auto_1fr] items-center gap-4 px-4 py-3 sm:px-6">
          <Link
            href="/dashboard"
            transitionTypes={direcao(atual, 0)}
            aria-label="Gestor de Investimento — página inicial"
            className="justify-self-start rounded-md transition-opacity hover:opacity-80"
          >
            <Logo />
          </Link>

          <nav aria-label="Principal" className="hidden items-center gap-1 md:flex">
            {LINKS.map(({ href, label, icon: Icon }, indice) => {
              const ativo = indice === atual;
              return (
                <PressableLink
                  key={href}
                  href={href}
                  transitionTypes={direcao(atual, indice)}
                  aria-current={ativo ? "page" : undefined}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-200",
                    ativo ? "text-accent" : "text-foreground-muted hover:bg-surface-hover hover:text-foreground",
                  )}
                >
                  {ativo && (
                    <m.span
                      layoutId="nav-ativo-largo"
                      transition={MOLA}
                      aria-hidden
                      className="absolute inset-0 rounded-lg bg-accent/12 ring-1 ring-accent/25"
                    />
                  )}
                  <Icon size={16} aria-hidden className="relative" />
                  <span className="relative">{label}</span>
                  <IndicadorPendente />
                </PressableLink>
              );
            })}
          </nav>
          <span className="md:hidden" />

          <div className="flex items-center gap-3 justify-self-end">
            <span className="hidden text-sm text-foreground-muted lg:inline">{userName}</span>
            <LogoutButton />
          </div>
        </div>
      </header>

      <nav
        aria-label="Principal"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-5 items-end px-2">
          {LINKS.slice(0, 2).map((link, indice) => (
            <SeparadorMovel key={link.href} link={link} ativo={atual === indice} tipos={direcao(atual, indice)} />
          ))}
          <div className="flex justify-center">
            <PressableLink
              href="/transactions/new"
              aria-label="Registar movimento"
              className="-mt-5 mb-2 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-lg shadow-accent/35 ring-4 ring-surface"
            >
              <Plus size={26} strokeWidth={2.5} />
            </PressableLink>
          </div>
          {LINKS.slice(2).map((link, i) => (
            <SeparadorMovel key={link.href} link={link} ativo={atual === i + 2} tipos={direcao(atual, i + 2)} />
          ))}
        </div>
      </nav>
    </>
  );
}

function SeparadorMovel({
  link: { href, label, icon: Icon },
  ativo,
  tipos,
}: {
  link: (typeof LINKS)[number];
  ativo: boolean;
  tipos: string[] | undefined;
}) {
  return (
    <PressableLink
      href={href}
      transitionTypes={tipos}
      aria-current={ativo ? "page" : undefined}
      className={cn(
        "flex flex-col items-center gap-0.5 rounded-xl py-2 text-[10px] font-medium transition-colors",
        ativo ? "text-accent" : "text-foreground-muted",
      )}
    >
      <span className="relative flex h-7 w-12 items-center justify-center">
        {ativo && (
          <m.span layoutId="nav-ativo-movel" transition={MOLA} aria-hidden className="absolute inset-0 rounded-full bg-accent/14" />
        )}
        <Icon size={19} aria-hidden className="relative" strokeWidth={ativo ? 2.4 : 2} />
      </span>
      {label}
      <IndicadorPendente />
    </PressableLink>
  );
}
