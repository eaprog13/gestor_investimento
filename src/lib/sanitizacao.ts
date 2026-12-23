// Limpeza de tudo o que vem de um formulário, antes de validar. O React já
// escapa o texto ao mostrá-lo (não há HTML injetável); isto trata do resto:
// caracteres invisíveis que baralham pesquisas e o que se vê no ecrã, e
// números escritos à portuguesa.

/** Controlo (exceto \t \n \r), largura zero e marcas de direção (as que invertem o texto à vista). */
const INVISIVEIS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g;

/** Uma linha: sem invisíveis, acentos normalizados (NFC), espaços seguidos reduzidos a um. */
export function limparTexto(valor: unknown): unknown {
  if (typeof valor !== "string") return valor;
  return valor.normalize("NFC").replace(INVISIVEIS, "").replace(/\s+/g, " ").trim();
}

/** Como limparTexto, mas mantém as mudanças de linha (campos de notas grandes). */
export function limparTextoLongo(valor: unknown): unknown {
  if (typeof valor !== "string") return valor;
  return valor
    .normalize("NFC")
    .replace(INVISIVEIS, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const NUMERO = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;

/**
 * "12,50" = "12.50"; "1 234,56" e "1.234,56" = 1234.56. Com vírgula, os
 * pontos são separadores de milhar; sem vírgula, o ponto é decimal (uma
 * quantidade de "1.234" não são mil unidades). NaN se não for um número.
 */
export function lerDecimal(texto: string): number {
  const semEspacos = texto.replace(/\s/g, "");
  const normalizado = semEspacos.includes(",") ? semEspacos.replace(/\./g, "").replace(",", ".") : semEspacos;
  return NUMERO.test(normalizado) ? Number(normalizado) : NaN;
}
