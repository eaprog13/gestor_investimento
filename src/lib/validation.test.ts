import { describe, expect, it } from "vitest";
import { assetSchema, loginSchema, transactionSchema, userSchema, valuationSchema } from "@/lib/validation";

const ATIVO = "6f1c2b1e-1111-4222-8333-444455556666";

describe("assetSchema", () => {
  it("aceita um ativo válido e maiusculiza a moeda", () => {
    const result = assetSchema.safeParse({ name: "ETF MSCI World", category: "Ações", currency: "eur" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.currency).toBe("EUR");
  });

  it("rejeita código de moeda com tamanho errado", () => {
    expect(assetSchema.safeParse({ name: "X", category: "Y", currency: "EU" }).success).toBe(false);
    expect(assetSchema.safeParse({ name: "X", category: "Y", currency: "EURO" }).success).toBe(false);
  });

  it("rejeita nome/categoria vazios", () => {
    expect(assetSchema.safeParse({ name: "", category: "Y", currency: "EUR" }).success).toBe(false);
    expect(assetSchema.safeParse({ name: "X", category: "", currency: "EUR" }).success).toBe(false);
  });

  it("cotação automática é opcional — sem fornecedor, sem símbolo, é válido", () => {
    const result = assetSchema.safeParse({ name: "Depósito", category: "Poupanças", currency: "EUR" });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.priceProvider).toBeNull();
      expect(result.data.priceSymbol).toBeNull();
    }
  });

  it("aceita fornecedor + símbolo válidos (id CoinGecko e ticker com sufixo de bolsa)", () => {
    const cripto = assetSchema.safeParse({ name: "BTC", category: "Cripto", currency: "EUR", priceProvider: "coingecko", priceSymbol: "bitcoin" });
    expect(cripto.success).toBe(true);

    const etf = assetSchema.safeParse({ name: "ETF", category: "ETFs", currency: "EUR", priceProvider: "alphavantage", priceSymbol: "IWDA.LON" });
    expect(etf.success).toBe(true);
  });

  it("rejeita fornecedor sem símbolo", () => {
    const result = assetSchema.safeParse({ name: "BTC", category: "Cripto", currency: "EUR", priceProvider: "coingecko" });
    expect(result.success).toBe(false);
  });

  it("rejeita símbolo com caracteres inválidos (ex: espaços)", () => {
    const result = assetSchema.safeParse({
      name: "BTC",
      category: "Cripto",
      currency: "EUR",
      priceProvider: "coingecko",
      priceSymbol: "bit coin!",
    });
    expect(result.success).toBe(false);
  });
});

describe("transactionSchema", () => {
  it("aceita uma transação válida sem quantidade/preço (ex: DEPOSIT)", () => {
    const result = transactionSchema.safeParse({
      assetId: ATIVO,
      type: "DEPOSIT",
      date: "2026-08-15",
      amount: "500",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.quantity).toBeNull();
      expect(result.data.unitPrice).toBeNull();
    }
  });

  it("rejeita amount não positivo", () => {
    expect(
      transactionSchema.safeParse({ assetId: ATIVO, type: "BUY", date: "2026-08-15", amount: "0" }).success
    ).toBe(false);
  });

  it("rejeita tipo de transação desconhecido", () => {
    expect(
      transactionSchema.safeParse({ assetId: ATIVO, type: "TRANSFER", date: "2026-08-15", amount: "10" }).success
    ).toBe(false);
  });
});

describe("valuationSchema", () => {
  it("aceita valor zero (liquidação total) mas rejeita negativo", () => {
    expect(valuationSchema.safeParse({ assetId: ATIVO, date: "2026-08-15", value: "0" }).success).toBe(true);
    expect(valuationSchema.safeParse({ assetId: ATIVO, date: "2026-08-15", value: "-1" }).success).toBe(false);
  });
});

describe("userSchema", () => {
  it("rejeita password curta", () => {
    const result = userSchema.safeParse({ name: "Ana", email: "ana@x.com", password: "Curta1A" });
    expect(result.success).toBe(false);
  });

  it("rejeita password comprida mas sem variedade de caracteres (só dígitos, só minúsculas)", () => {
    expect(userSchema.safeParse({ name: "Ana", email: "ana@x.com", password: "1234567890" }).success).toBe(false);
    expect(userSchema.safeParse({ name: "Ana", email: "ana@x.com", password: "minusculas" }).success).toBe(false);
    expect(userSchema.safeParse({ name: "Ana", email: "ana@x.com", password: "MAIUSCULAS" }).success).toBe(false);
  });

  it("aceita dados válidos", () => {
    const result = userSchema.safeParse({ name: "Ana", email: "ana@x.com", password: "Password123" });
    expect(result.success).toBe(true);
  });
});

describe("loginSchema", () => {
  it("rejeita email inválido", () => {
    expect(loginSchema.safeParse({ email: "não-é-email", password: "x" }).success).toBe(false);
  });
});

describe("sanitização", () => {
  const base = { assetId: ATIVO, type: "BUY", date: "2026-08-15", amount: "10" };
  const erro = (over: object) => transactionSchema.safeParse({ ...base, ...over }).error?.issues[0]?.message;
  const dados = (over: object) => transactionSchema.parse({ ...base, ...over });

  it("aceita números à portuguesa e arredonda ao cêntimo", () => {
    expect(dados({ amount: "12,50" }).amount).toBe(12.5);
    expect(dados({ amount: "1.234,56" }).amount).toBe(1234.56);
    expect(dados({ amount: "1 234,567" }).amount).toBe(1234.57);
    expect(dados({ quantity: "0,00012345" }).quantity).toBe(0.00012345);
    expect(dados({ quantity: "1e-8" }).quantity).toBe(1e-8);
  });

  it("recusa números que não o são, negativos ou absurdos", () => {
    expect(erro({ amount: "" })).toBe("Indica um valor válido.");
    expect(erro({ amount: "12abc" })).toBe("Indica um valor válido.");
    expect(erro({ amount: "0x10" })).toBe("Indica um valor válido.");
    expect(erro({ amount: "1e300" })).toBe("Valor demasiado alto.");
    expect(erro({ amount: "0,001" })).toBe("O valor tem de ser maior que zero.");
    expect(erro({ quantity: "-5" })).toBe("A quantidade não pode ser negativa.");
  });

  it("recusa datas impossíveis, antigas ou futuras", () => {
    expect(erro({ date: "" })).toBe("Indica uma data.");
    expect(erro({ date: "2062-99-99" })).toBe("Esta data não existe.");
    expect(erro({ date: "2026-02-30" })).toBe("Esta data não existe.");
    expect(erro({ date: "1890-01-01" })).toBe("Data demasiado antiga.");
    expect(erro({ date: "2099-01-01" })).toBe("A data não pode ser no futuro.");
  });

  it("só aceita UUIDs como ativo", () => {
    expect(erro({ assetId: "a1" })).toBe("Escolhe um ativo.");
  });

  it("limpa caracteres invisíveis e espaços a mais", () => {
    expect(dados({ notes: "  compra\u200B \u202E mensal\u0000 " }).notes).toBe("compra mensal");
    expect(dados({ notes: null }).notes).toBeUndefined();
    const ativo = assetSchema.parse({ name: " ETF   World ", category: "Ac\u0327o\u0303es", currency: "EUR", notes: "a\r\n\r\n\r\n\r\nb" });
    expect(ativo).toMatchObject({ name: "ETF World", category: "Ações", notes: "a\n\nb" });
  });

  it("moeda tem de ser três letras (\"12€\" rebentava o Intl)", () => {
    expect(assetSchema.safeParse({ name: "X", category: "Y", currency: "12€" }).success).toBe(false);
  });
});
