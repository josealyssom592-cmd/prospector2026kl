import { Info } from "lucide-react";

/** Aviso da abordagem (os textos são locais e instantâneos; não há tradução automática). */
export function MessageStatus({ note }: { pending?: boolean; error?: string | null; note?: string | null }) {
  if (!note) return null;
  return <p role="note" className="flex items-center gap-2 text-xs text-muted-foreground"><Info className="size-4 shrink-0" aria-hidden />{note}</p>;
}
