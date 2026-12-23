"use client"; // Error boundaries têm de ser Client Components

import { useEffect } from "react";
import Link from "next/link";
import { RotateCw, TriangleAlert } from "lucide-react";
import { Pressable } from "@/components/ui/pressable";

/**
 * Erro inesperado numa página da app (base de dados em baixo, rede, ...).
 * O menu continua visível (o layout não é afetado) e há sempre um caminho
 * de volta: tentar de novo ou ir para o início. No Next 16 recupera-se com
 * retry() — ver node_modules/next/dist/docs/app/api-reference/file-conventions/error.md.
 */
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="animate-entrada mx-auto flex max-w-sm flex-col items-center gap-3 rounded-2xl border border-border bg-surface p-8 text-center">
      <span className="animate-selo flex h-11 w-11 items-center justify-center rounded-full bg-danger/10 text-danger">
        <TriangleAlert size={20} />
      </span>
      <h1 className="text-base font-semibold">Algo correu mal</h1>
      <p className="text-sm text-foreground-muted">
        Não foi possível carregar esta página. Os teus dados estão seguros — tenta de novo dentro de momentos.
      </p>
      <div className="mt-2 flex gap-2">
        <Pressable
          type="button"
          onClick={() => retry()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-accent-foreground"
        >
          <RotateCw size={15} aria-hidden />
          Tentar de novo
        </Pressable>
        <Link
          href="/"
          className="rounded-xl border border-border px-4 py-2.5 text-sm font-medium text-foreground-muted hover:bg-surface-muted"
        >
          Início
        </Link>
      </div>
    </div>
  );
}
