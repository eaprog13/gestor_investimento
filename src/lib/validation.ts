import { z } from "zod";
import { COLOR_SCHEME_OPTIONS } from "@/lib/colorScheme";
import { lerDecimal, limparTexto, limparTextoLongo } from "@/lib/sanitizacao";
import { THEME_OPTIONS } from "@/lib/theme";

export const TRANSACTION_TYPES = [
  "BUY",
  "SELL",
  "DEPOSIT",
  "WITHDRAWAL",
  "DIVIDEND",
  "INTEREST",
  "FEE",
] as const;

/** Ids vindos do browser: só UUIDs chegam à base de dados (guid = qualquer versão, como o Postgres). */
export const idSchema = z.guid({ error: "Identificador inválido." });

/** Primeiro ano aceite — antes disto é quase de certeza um erro de digitação. */
const ANO_MINIMO = 1970;

/**
 * "yyyy-MM-dd" de um dia que existe mesmo, entre 1970 e amanhã. Antes
 * aceitava qualquer texto: uma data impossível rebentava a action e um ano
 * trocado (2062) desaparecia dos totais sem explicação. "Amanhã" e não
 * "hoje": o servidor corre em UTC, e à meia-noite em Portugal o dia do
 * browser já pode ser o seguinte.
 */
export const dataSchema = z
  .string({ error: "Indica uma data." })
  .min(1, "Indica uma data.")
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Indica uma data válida.", abort: true })
  .refine(
    (texto) => {
      const data = new Date(`${texto}T00:00:00Z`);
      return !Number.isNaN(data.getTime()) && data.toISOString().slice(0, 10) === texto;
    },
    { error: "Esta data não existe.", abort: true }
  )
  .refine((texto) => Number(texto.slice(0, 4)) >= ANO_MINIMO, { error: "Data demasiado antiga." })
  .refine((texto) => texto <= new Date(Date.now() + 86_400_000).toISOString().slice(0, 10), {
    error: "A data não pode ser no futuro.",
  });

const VALOR_MAXIMO = 1_000_000_000;

function decimal(mensagem: string) {
  return z.preprocess(
    (v) => (typeof v === "string" ? lerDecimal(v) : v),
    z.number({ error: mensagem }).max(VALOR_MAXIMO, "Valor demasiado alto.")
  );
}

/** Montante em dinheiro: arredondado ao cêntimo. */
function montante(mensagem: string) {
  return decimal(mensagem).transform((v) => Math.round(v * 100) / 100);
}

/** Campo numérico opcional: vazio ou zero = não se aplica. */
function decimalOpcional(mensagem: string, negativo: string) {
  return z.preprocess(
    (v) => (v === undefined || v === null || (typeof v === "string" && v.trim() === "") ? 0 : v),
    decimal(mensagem)
      .refine((v) => v >= 0, { error: negativo })
      .transform((v) => (v === 0 ? null : v))
  );
}

const notas = (maximo: number, limpar: (v: unknown) => unknown) =>
  z
    .preprocess((v) => limpar(v ?? ""), z.string().max(maximo, `Máximo de ${maximo} caracteres nas notas.`))
    .transform((v) => (v.length > 0 ? v : undefined));

// z.email() e não z.string().email() (obsoleto no zod 4); o "Indica o
// email." vem antes, para um campo vazio dar a mensagem certa.
const emailSchema = z.string().trim().min(1, { error: "Indica o email.", abort: true }).pipe(z.email({ error: "Email inválido." }));

const nomePessoa = z.preprocess(limparTexto, z.string({ error: "Indica o nome." }).min(2, "Nome demasiado curto.").max(80));

export const themeSchema = z.object({
  theme: z.enum(THEME_OPTIONS.map((t) => t.id) as [string, ...string[]], { error: "Cor inválida." }),
});

export const colorSchemeSchema = z.object({
  colorScheme: z.enum(COLOR_SCHEME_OPTIONS.map((o) => o.id) as [string, ...string[]], { error: "Modo inválido." }),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Indica a password."),
});

// Política reforçada (era só min(8), sem exigir nenhuma variedade de
// caracteres) — alinhada com a mesma regra já usada no helpdesk_smartcreative
// (ver src/app/api/auth/change-password/route.ts desse projeto): esta app
// guarda dados financeiros da família toda, não faz sentido ter uma
// política de password mais fraca do que um projeto B2B com dados menos
// sensíveis.
export const passwordSchema = z
  .string()
  .min(10, "A password tem de ter pelo menos 10 caracteres.")
  .max(128)
  .regex(/[A-Z]/, "Deve incluir pelo menos uma letra maiúscula.")
  .regex(/[a-z]/, "Deve incluir pelo menos uma letra minúscula.")
  .regex(/[0-9]/, "Deve incluir pelo menos um número.");

export const userSchema = z.object({
  name: nomePessoa,
  email: emailSchema,
  password: passwordSchema,
});

export const updateUserSchema = z.object({
  name: userSchema.shape.name,
});

export const newPasswordSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    error: "As passwords não coincidem.",
    path: ["confirmPassword"],
  });

/** Ver src/adapters/quotes/httpQuoteProvider.ts — fornecedores de cotação ao vivo suportados. */
export const PRICE_PROVIDERS = ["coingecko", "alphavantage"] as const;

/** Ver core/types.ts, AssetPurpose. */
export const ASSET_PURPOSES = ["emergency_fund", "savings"] as const;

export const assetSchema = z
  .object({
    name: z.preprocess(limparTexto, z.string({ error: "Indica um nome." }).min(1, "Indica um nome.").max(120, "Nome demasiado longo.")),
    category: z.preprocess(
      limparTexto,
      z.string({ error: "Indica uma categoria." }).min(1, "Indica uma categoria.").max(60, "Categoria demasiado longa.")
    ),
    currency: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      // três letras, não só três caracteres: "12€" passava e depois
      // rebentava todas as páginas (Intl.NumberFormat lança RangeError)
      .refine((v) => /^[A-Z]{3}$/.test(v), { error: "Código de moeda inválido (ex: EUR)." }),
    notes: notas(500, limparTextoLongo),
    priceProvider: z
      .string()
      .optional()
      .transform((v) => (v === "coingecko" || v === "alphavantage" ? v : null)),
    priceSymbol: z
      .string()
      .max(30)
      .optional()
      .transform((v) => (v && v.trim().length > 0 ? v.trim() : null)),
    // Rótulo independente da categoria — "isto é o fundo de emergência/a
    // poupança", mesmo que o ativo seja, por exemplo, um Certificado de
    // Aforro (categoria própria). Ver core/types.ts, AssetPurpose.
    purpose: z
      .string()
      .optional()
      .transform((v) => (v === "emergency_fund" || v === "savings" ? v : null)),
  })
  .refine((data) => !data.priceProvider || !!data.priceSymbol, {
    error: "Indica o símbolo para a cotação automática (ex: bitcoin, ou AAPL).",
    path: ["priceSymbol"],
  })
  // Letras/números/ponto/hífen chega para ids da CoinGecko ("bitcoin") e
  // tickers da Alpha Vantage, incluindo sufixo de bolsa ("IWDA.LON") — só
  // para apanhar erros de digitação cedo (espaços, símbolos estranhos);
  // vai para o URL do fetch sempre com encodeURIComponent (ver
  // src/adapters/quotes/httpQuoteProvider.ts), por isso não é uma questão
  // de injeção, é higiene de dados.
  .refine((data) => data.priceSymbol === null || /^[a-zA-Z0-9._-]+$/.test(data.priceSymbol), {
    error: "Símbolo inválido — usa só letras, números, ponto ou hífen (ex: bitcoin, AAPL, IWDA.LON).",
    path: ["priceSymbol"],
  });

export const transactionSchema = z.object({
  assetId: z.guid({ error: "Escolhe um ativo." }),
  type: z.enum(TRANSACTION_TYPES, { error: "Tipo de movimento inválido." }),
  date: dataSchema,
  quantity: decimalOpcional("Quantidade inválida.", "A quantidade não pode ser negativa."),
  unitPrice: decimalOpcional("Preço unitário inválido.", "O preço não pode ser negativo."),
  // depois de arredondar: 0,001 € passava como positivo e a BD recusava 0
  amount: montante("Indica um valor válido.").refine((v) => v > 0, { error: "O valor tem de ser maior que zero." }),
  notes: notas(300, limparTexto),
});

export const valuationSchema = z.object({
  assetId: z.guid({ error: "Escolhe um ativo." }),
  date: dataSchema,
  value: montante("Indica um valor válido.").refine((v) => v >= 0, { error: "O valor não pode ser negativo." }),
  notes: notas(300, limparTexto),
});
