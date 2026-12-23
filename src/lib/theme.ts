// Paleta fechada de cores de destaque (ver /preferencias) — nunca um hex
// livre: cada opção já traz o par claro/escuro com contraste pensado para
// --accent-foreground (globals.css). O azul por omissão é a cor de sempre
// da app.
export type ThemeId = "blue" | "green" | "purple" | "orange" | "pink" | "teal";

export const THEME_OPTIONS: { id: ThemeId; label: string; light: string; dark: string }[] = [
  { id: "blue", label: "Azul", light: "#2a78d6", dark: "#3987e5" },
  { id: "green", label: "Verde", light: "#16a34a", dark: "#22c55e" },
  { id: "purple", label: "Roxo", light: "#7c3aed", dark: "#a78bfa" },
  { id: "orange", label: "Laranja", light: "#ea580c", dark: "#fb923c" },
  { id: "pink", label: "Rosa", light: "#db2777", dark: "#f472b6" },
  { id: "teal", label: "Verde-água", light: "#0d9488", dark: "#2dd4bf" },
];

export const DEFAULT_THEME: ThemeId = "blue";

export function resolveTheme(id: string) {
  return THEME_OPTIONS.find((t) => t.id === id) ?? THEME_OPTIONS.find((t) => t.id === DEFAULT_THEME)!;
}
