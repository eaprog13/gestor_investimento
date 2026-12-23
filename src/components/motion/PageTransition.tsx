import { ViewTransition, type ReactNode } from "react";

/**
 * Envolve o conteúdo de cada página (page.tsx — não o layout, que não
 * desmonta entre páginas e por isso nunca "entra" nem "sai"). Os links do
 * menu marcam a direção (Nav.tsx, transitionTypes): o separador à direita
 * desliza da direita, o da esquerda da esquerda; qualquer outro link
 * ("Ver tudo", um ativo) sobe ligeiramente. default="none": as
 * atualizações dentro da mesma página (gravar, filtrar) não animam a
 * página toda. CSS em globals.css (".pagina-*").
 */
export function PageTransition({ children }: { children: ReactNode }) {
  return (
    <ViewTransition
      enter={{ "nav-forward": "pagina-avanca", "nav-back": "pagina-recua", default: "pagina-entra" }}
      exit={{ "nav-forward": "pagina-avanca", "nav-back": "pagina-recua", default: "pagina-sai" }}
      default="none"
    >
      {children}
    </ViewTransition>
  );
}
