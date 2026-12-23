"use server";

import { revalidatePath } from "next/cache";
import { obterContentor } from "@/composition/container";
import { atualizarAparencia } from "@/core/services/userService";
import { requireSession } from "@/lib/auth/session";
import { colorSchemeSchema, themeSchema } from "@/lib/validation";

export type ActionState = { status: "idle" | "error" | "success"; message?: string };

/** Sempre a própria sessão — nunca recebe um "id" de fora. */
async function guardar(dados: { theme?: string; colorScheme?: string }): Promise<ActionState> {
  const session = await requireSession();
  try {
    await atualizarAparencia(obterContentor(), session.sub, dados);
  } catch (erro) {
    // O caso esperado: as colunas novas de "profiles" ainda não existem.
    console.error("[preferencias]", erro);
    return { status: "error", message: "Não foi possível guardar. Já correste o supabase/schema.sql atualizado?" };
  }
  // a cor e o modo aplicam-se no layout: todas as páginas mudam
  revalidatePath("/", "layout");
  return { status: "success" };
}

export async function updateTheme(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = themeSchema.safeParse({ theme: formData.get("theme") });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  return guardar(parsed.data);
}

export async function updateColorScheme(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = colorSchemeSchema.safeParse({ colorScheme: formData.get("colorScheme") });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  return guardar(parsed.data);
}
