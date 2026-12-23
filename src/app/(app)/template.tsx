import { PageTransition } from "@/components/motion/PageTransition";

/**
 * Ao contrário do layout, o template volta a montar-se em cada navegação
 * entre páginas (ver node_modules/next/dist/docs/app/api-reference/file-conventions/template.md)
 * — é isso que dá à transição uma página que "sai" e outra que "entra".
 * Mudar só a query string (filtros do livro-razão) não o remonta:
 * aí a página fica no sítio e só o conteúdo troca.
 */
export default function Template({ children }: { children: React.ReactNode }) {
  return <PageTransition>{children}</PageTransition>;
}
