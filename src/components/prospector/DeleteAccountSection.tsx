import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/features/auth/AuthProvider";
import { getStorageUser } from "@/features/auth/user-storage";
import { DELETE_ACCOUNT_PHRASE, deleteMyAccount } from "@/lib/account.functions";

/** Remove deste navegador todas as chaves da conta excluída (dados locais e cache da nuvem). */
export function forgetAccountLocally(storage: Pick<Storage, "length" | "key" | "removeItem">, userId: string) {
  const marker = `:user:${userId}`;
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (key?.includes(marker)) keys.push(key);
  }
  keys.forEach((key) => storage.removeItem(key));
  return keys.length;
}

export function DeleteAccountSection() {
  const { signOut } = useAuth();
  const [phrase, setPhrase] = useState("");
  const [busy, setBusy] = useState(false);
  const ready = phrase.trim() === DELETE_ACCOUNT_PHRASE;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Apaga definitivamente a sua conta e todos os dados dela: leads, histórico, follow-ups, vendas, registro de empresas abordadas,
        histórico de pesquisas, metas e preferências. Não é possível desfazer. Faça um backup antes, se quiser guardar uma cópia.
      </p>
      <div className="grid gap-1.5 sm:max-w-sm">
        <Label htmlFor="delete-phrase">Digite {DELETE_ACCOUNT_PHRASE} para confirmar</Label>
        <Input id="delete-phrase" value={phrase} onChange={(e) => setPhrase(e.target.value)} autoComplete="off" />
      </div>
      <Button
        variant="destructive"
        disabled={!ready || busy}
        onClick={async () => {
          setBusy(true);
          const userId = getStorageUser();
          try {
            const result = await deleteMyAccount({ data: { confirmation: DELETE_ACCOUNT_PHRASE } });
            if (!result.ok) {
              toast.error(result.message);
              return;
            }
            if (userId) forgetAccountLocally(window.localStorage, userId);
            await signOut();
            toast.success("Conta excluída. Seus dados foram apagados.");
          } catch {
            toast.error("Não foi possível excluir a conta agora. Verifique a conexão e tente novamente.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Excluindo…" : "Excluir minha conta definitivamente"}
      </Button>
    </div>
  );
}
