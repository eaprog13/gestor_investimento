import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { UtilizadorAutenticado } from "@/core/ports/auth";
import { COOKIE_ATIVIDADE, INATIVIDADE_MAXIMA_MS, criarValorAtividade } from "@/lib/security/sessionActivity";

const MEMBRO: UtilizadorAutenticado = {
  id: "0b6f1c2e-3d4a-4b5c-8d9e-0f1a2b3c4d5e",
  email: "membro@familia.pt",
  name: "Membro",
  membro: true,
};

// Os cookies do pedido e o utilizador que o fornecedor devolve, trocados
// em cada teste.
let cookiesDoPedido: Record<string, string> = {};
let utilizadorDoFornecedor: UtilizadorAutenticado | null = MEMBRO;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (nome: string) => (nome in cookiesDoPedido ? { name: nome, value: cookiesDoPedido[nome] } : undefined),
  }),
}));

vi.mock("@/composition/autenticacaoPedido", () => ({
  autenticacaoDoPedido: async () => ({ utilizadorAtual: async () => utilizadorDoFornecedor }),
}));

const { getSession, requireSession } = await import("./session");

beforeAll(() => {
  process.env.SESSION_ACTIVITY_SECRET = "segredo-de-teste-com-tamanho-suficiente";
});

beforeEach(() => {
  cookiesDoPedido = {};
  utilizadorDoFornecedor = MEMBRO;
});

describe("getSession", () => {
  it("devolve a sessão de um membro com atividade recente", async () => {
    const agora = Date.now();
    cookiesDoPedido[COOKIE_ATIVIDADE] = criarValorAtividade(MEMBRO.id, agora - 60_000, agora - 1_000);
    expect(await getSession()).toEqual({ sub: MEMBRO.id, email: MEMBRO.email, name: MEMBRO.name });
  });

  // Antes, o timeout só existia no proxy — que ignora pedidos marcados como
  // prefetch. Estes casos passavam no layout e nas Server Actions.
  it("recusa a sessão sem cookie de atividade, mesmo com sessão válida no fornecedor", async () => {
    expect(await getSession()).toBeNull();
    await expect(requireSession()).rejects.toThrow("Não autenticado.");
  });

  it("recusa a sessão parada há mais de 30 minutos", async () => {
    const agora = Date.now();
    const ultima = agora - INATIVIDADE_MAXIMA_MS - 1_000;
    cookiesDoPedido[COOKIE_ATIVIDADE] = criarValorAtividade(MEMBRO.id, ultima - 60_000, ultima);
    expect(await getSession()).toBeNull();
  });

  it("recusa o cookie de atividade de outro utilizador", async () => {
    const agora = Date.now();
    cookiesDoPedido[COOKIE_ATIVIDADE] = criarValorAtividade("9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d", agora, agora);
    expect(await getSession()).toBeNull();
  });

  it("recusa quem não é membro, mesmo com atividade válida", async () => {
    utilizadorDoFornecedor = { ...MEMBRO, membro: false };
    const agora = Date.now();
    cookiesDoPedido[COOKIE_ATIVIDADE] = criarValorAtividade(MEMBRO.id, agora, agora);
    expect(await getSession()).toBeNull();
  });
});
