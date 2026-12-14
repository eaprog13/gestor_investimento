import { PaginaACarregar } from "@/components/PaginaACarregar";

// O loading.tsx de (app) só cobre a troca entre secções: de /assets para
// /assets/[id] a secção é a mesma e a página antiga ficava parada à espera
// da cotação ao vivo do ativo. Este cobre o detalhe (e a edição, abaixo).
export default function Loading() {
  return <PaginaACarregar />;
}
