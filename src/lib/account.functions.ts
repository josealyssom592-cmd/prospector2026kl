import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Frase exigida para confirmar a exclusão definitiva (evita clique acidental). */
export const DELETE_ACCOUNT_PHRASE = "EXCLUIR MINHA CONTA";

/**
 * Exclui a conta autenticada e, em cascata, todos os dados dela (leads, histórico, follow-ups, vendas,
 * marcas de contato, pesquisas, cota, metas e preferências). O usuário vem só da sessão verificada no servidor.
 */
export const deleteMyAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ confirmation: z.literal(DELETE_ACCOUNT_PHRASE) }).parse(input))
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.deleteUser(context.userId);
    if (error) {
      console.error("deleteMyAccount failed", { status: error.status ?? null });
      return { ok: false as const, message: "Não foi possível excluir a conta agora. Tente novamente em instantes." };
    }
    return { ok: true as const };
  });
