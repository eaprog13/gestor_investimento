import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // O repo tem outros projetos (e lockfiles) acima desta pasta; fixar a
  // raiz do workspace para o Turbopack não tentar inferi-la.
  turbopack: {
    root: path.resolve(__dirname),
  },
  // Sem isto, o Next manda sempre "X-Powered-By: Next.js" em toda a
  // resposta — não é uma vulnerabilidade em si, mas não há razão nenhuma
  // para anunciar a framework a quem estiver a sondar o site. Confirmado
  // com curl que o cabeçalho desaparece depois disto.
  poweredByHeader: false,
  experimental: {
    // Voltar a uma página visitada há menos de 30 s reaproveita-a no browser
    // em vez de a pedir outra vez: a navegação entre separadores fica
    // instantânea. Qualquer gravação (revalidatePath nas Server Actions)
    // invalida esta cache; só o que OUTRO membro registar pode demorar até
    // 30 s a aparecer sem recarregar.
    staleTimes: { dynamic: 30 },
  },
};

export default nextConfig;
