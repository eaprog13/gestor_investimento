import { PaginaACarregar } from "@/components/PaginaACarregar";

// Envolve cada secção da app (dashboard, ativos, livro-razão,
// utilizadores) num <Suspense>: ao clicar na navbar a página muda logo para
// o esqueleto e a navbar continua utilizável enquanto o servidor responde.
// Ver node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/loading.md.
export default function Loading() {
  return <PaginaACarregar />;
}
