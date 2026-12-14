import { afterEach, describe, expect, it, vi } from "vitest";
import { RepositorioCotacoesHttp } from "./httpQuoteProvider";

function respostaCoinGecko(id: string, preco: number) {
  return new Response(JSON.stringify({ [id]: { eur: preco } }), { status: 200 });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

// Cada teste usa um símbolo diferente: a memória de cotações é do módulo
// (partilhada por todos os pedidos da mesma instância, que é o objetivo).
describe("RepositorioCotacoesHttp", () => {
  it("devolve a cotação guardada sem voltar a esperar pelo limitador nem a pedir", async () => {
    const fetchFalso = vi.fn(async () => respostaCoinGecko("moeda-a", 42));
    vi.stubGlobal("fetch", fetchFalso);
    const cotacoes = new RepositorioCotacoesHttp();

    expect(await cotacoes.obterPreco("coingecko", "moeda-a", "EUR")).toBe(42);

    // Sem a memória, o 2.º pedido esperava 1.5s pelo limitador da CoinGecko.
    const inicio = Date.now();
    expect(await cotacoes.obterPreco("coingecko", "moeda-a", "EUR")).toBe(42);
    expect(Date.now() - inicio).toBeLessThan(200);
    expect(fetchFalso).toHaveBeenCalledTimes(1);
  });

  it("pedidos simultâneos ao mesmo ativo partilham um único fetch", async () => {
    const fetchFalso = vi.fn(async () => respostaCoinGecko("moeda-b", 7));
    vi.stubGlobal("fetch", fetchFalso);
    const cotacoes = new RepositorioCotacoesHttp();

    const precos = await Promise.all([
      cotacoes.obterPreco("coingecko", "moeda-b", "EUR"),
      cotacoes.obterPreco("coingecko", "moeda-b", "EUR"),
    ]);
    expect(precos).toEqual([7, 7]);
    expect(fetchFalso).toHaveBeenCalledTimes(1);
  });

  it("uma cotação falhada também fica guardada (não custa a espera em cada página)", async () => {
    const fetchFalso = vi.fn(async () => new Response("{}", { status: 429 }));
    vi.stubGlobal("fetch", fetchFalso);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const cotacoes = new RepositorioCotacoesHttp();

    expect(await cotacoes.obterPreco("coingecko", "moeda-c", "EUR")).toBeNull();
    expect(await cotacoes.obterPreco("coingecko", "moeda-c", "EUR")).toBeNull();
    expect(fetchFalso).toHaveBeenCalledTimes(1);
  });
});
