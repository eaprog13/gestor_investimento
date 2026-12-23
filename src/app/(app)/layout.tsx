import { ViewTransition } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { getCurrentProfile } from "@/lib/data";
import { resolveColorScheme } from "@/lib/colorScheme";
import { resolveTheme } from "@/lib/theme";
import { ToastProvider } from "@/components/feedback/Toaster";
import { MotionProvider } from "@/components/motion/MotionProvider";
import { ID_RAIZ_APP } from "@/components/ui/raiz-app";
import { Nav } from "@/components/Nav";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // O proxy (src/proxy.ts) já protege as rotas — esta verificação é uma
  // segunda linha de defesa (defesa em profundidade), como recomendado pela
  // documentação do Next.js para Server Functions.
  const session = await getSession();
  if (!session) redirect("/login");

  const perfil = await getCurrentProfile();
  const tema = resolveTheme(perfil?.theme ?? "");
  // "system" não escreve o atributo: o CSS já segue prefers-color-scheme
  const colorScheme = resolveColorScheme(perfil?.colorScheme ?? "");
  const modo = colorScheme === "system" ? undefined : colorScheme;

  return (
    // Só anima quando a cor/modo muda em Preferências (transição "tema"): a
    // app inteira faz um crossfade. Em qualquer outra atualização fica quieta.
    <ViewTransition update={{ tema: "tema-troca", default: "none" }} default="none">
      <div
        id={ID_RAIZ_APP}
        data-theme={tema.id}
        data-mode={modo}
        // fundo e texto aqui, não só no <body>: com data-mode as variáveis
        // têm outro valor neste elemento, e o do <body> aparecia por trás
        className="flex min-h-screen flex-1 flex-col bg-background text-foreground"
      >
        {/* cores de uma lista fechada (lib/theme.ts), nunca texto do utilizador */}
        <style>{`
          div[data-theme="${tema.id}"] { --accent: ${tema.light}; }
          @media (prefers-color-scheme: dark) {
            div[data-theme="${tema.id}"]:not([data-mode="light"]) { --accent: ${tema.dark}; }
          }
          div[data-theme="${tema.id}"][data-mode="dark"] { --accent: ${tema.dark}; }
        `}</style>
        <MotionProvider>
          <ToastProvider>
            <Nav userName={session.name} />
            {/* pb-32 no telemóvel: espaço para a barra de baixo (Nav) */}
            <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-32 sm:px-6 sm:py-8 md:pb-12">{children}</main>
          </ToastProvider>
        </MotionProvider>
      </div>
    </ViewTransition>
  );
}
