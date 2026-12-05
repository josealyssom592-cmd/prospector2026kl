import { useMemo, useState } from "react";
import { CheckCircle2, Mail, MessageCircle, Trash2, X } from "lucide-react";
import { copyEmails } from "@/components/prospector/EmailTools";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { BulkMessagesDialog } from "@/components/prospector/BulkMessagesDialog";
import { useProspector } from "@/features/prospector/store";
import type { Business } from "@/types";

export function selectionLabel(count: number) {
  return `${count} ${count === 1 ? "selecionada" : "selecionadas"}`;
}

/** Barra fixa com as ações em lote da seleção. */
export function SelectionBar() {
  const { selection, clearSelection, emailOf } = useProspector();
  const [listOpen, setListOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [messagesOpen, setMessagesOpen] = useState(false);

  if (selection.length === 0) return null;

  return (
    <>
      <div className="fixed inset-x-0 bottom-16 z-40 px-3 pb-2 lg:bottom-0 lg:px-6 lg:pb-4">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-2 rounded-xl border border-primary/40 bg-card/95 p-3 shadow-lg backdrop-blur">
          <p className="flex items-center gap-2 text-sm font-medium text-foreground">
            <CheckCircle2 className="size-4 text-primary" aria-hidden />
            <span className="hidden sm:inline">{selectionLabel(selection.length)}</span>
            <span className="sm:hidden">{selection.length}</span>
            <span className="hidden text-muted-foreground sm:inline">empresas</span>
          </p>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button size="sm" variant="outline" className="h-10" onClick={() => setListOpen(true)}>
              Ver
            </Button>
            <Button size="sm" className="h-10" onClick={() => setMessagesOpen(true)}>
              <MessageCircle className="size-4" aria-hidden />
              Enviar mensagens
            </Button>
            <Button size="sm" variant="outline" className="h-10" onClick={() => void copyEmails(selection, emailOf)}>
              <Mail className="size-4" aria-hidden />
              Copiar e-mails
            </Button>
          </div>
        </div>
      </div>

      <BulkMessagesDialog open={messagesOpen} onOpenChange={setMessagesOpen} />
      <SelectionSheet open={listOpen} onOpenChange={setListOpen} onClear={() => setClearOpen(true)} />

      <AlertDialog open={clearOpen} onOpenChange={setClearOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover todas as empresas da seleção?</AlertDialogTitle>
            <AlertDialogDescription>
              Isso limpa apenas a seleção temporária. Os leads já salvos continuam no seu CRM.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                clearSelection();
                toast.success("Seleção limpa.");
              }}
            >
              Limpar seleção
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Lista das empresas selecionadas, agrupadas por categoria, com busca e filtros. */
function SelectionSheet({
  open,
  onOpenChange,
  onClear,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onClear: () => void;
}) {
  const { selection, deselectMany } = useProspector();
  const [term, setTerm] = useState("");
  const [category, setCategory] = useState("todas");
  const [city, setCity] = useState("todas");
  const [minScore, setMinScore] = useState(0);
  const [onlyNoSite, setOnlyNoSite] = useState(false);
  const [onlyPhone, setOnlyPhone] = useState(false);
  const [marked, setMarked] = useState<string[]>([]);

  const categories = useMemo(
    () => Array.from(new Set(selection.map((b) => b.category))).sort(),
    [selection],
  );
  const cities = useMemo(
    () => Array.from(new Set(selection.map((b) => b.city).filter(Boolean) as string[])).sort(),
    [selection],
  );

  const visible = useMemo(() => {
    const t = term.trim().toLowerCase();
    return selection
      .filter((b) => (t ? `${b.name} ${b.city ?? ""} ${b.category}`.toLowerCase().includes(t) : true))
      .filter((b) => (category === "todas" ? true : b.category === category))
      .filter((b) => (city === "todas" ? true : b.city === city))
      .filter((b) => b.score >= minScore)
      .filter((b) => (onlyNoSite ? !b.website : true))
      .filter((b) => (onlyPhone ? !!b.phone : true));
  }, [selection, term, category, city, minScore, onlyNoSite, onlyPhone]);

  const grouped = useMemo(() => {
    const map = new Map<string, Business[]>();
    for (const b of visible) map.set(b.category, [...(map.get(b.category) ?? []), b]);
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [visible]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
        <SheetHeader className="border-b border-border p-4">
          <SheetTitle>Empresas selecionadas ({selection.length})</SheetTitle>
        </SheetHeader>

        <div className="space-y-3 border-b border-border p-4">
          <Input
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Pesquisar na seleção"
            className="h-11"
          />
          <div className="grid gap-2 sm:grid-cols-3">
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger className="h-10">
                <SelectValue placeholder="Categoria" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas as categorias</SelectItem>
                {categories.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={city} onValueChange={setCity}>
              <SelectTrigger className="h-10">
                <SelectValue placeholder="Cidade" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas as cidades</SelectItem>
                {cities.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              type="number"
              min={0}
              max={100}
              value={minScore}
              onChange={(e) => setMinScore(Number(e.target.value) || 0)}
              className="h-10"
              aria-label="Score mínimo"
              placeholder="Score mínimo"
            />
          </div>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex min-h-10 items-center gap-2">
              <Checkbox checked={onlyNoSite} onCheckedChange={(v) => setOnlyNoSite(v === true)} />
              Sem site
            </label>
            <label className="flex min-h-10 items-center gap-2">
              <Checkbox checked={onlyPhone} onCheckedChange={(v) => setOnlyPhone(v === true)} />
              Com telefone
            </label>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {grouped.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma empresa com esses filtros.</p>
          ) : (
            <div className="space-y-5">
              {grouped.map(([groupName, items]) => (
                <section key={groupName} className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {groupName} ({items.length})
                  </h3>
                  <ul className="space-y-2">
                    {items.map((b) => (
                      <li
                        key={b.id}
                        className="flex items-center gap-3 rounded-lg border border-border p-3 text-sm"
                      >
                        <Checkbox
                          checked={marked.includes(b.id)}
                          onCheckedChange={(v) =>
                            setMarked((prev) => (v === true ? [...prev, b.id] : prev.filter((i) => i !== b.id)))
                          }
                          aria-label={`Marcar ${b.name}`}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-foreground">{b.name}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {[b.city, b.state].filter(Boolean).join(" - ")}
                            {b.website ? "" : " · sem site"}
                          </p>
                        </div>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-9 shrink-0"
                          aria-label={`Remover ${b.name} da seleção`}
                          onClick={() => deselectMany([b.id])}
                        >
                          <X className="size-4" aria-hidden />
                        </Button>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2 border-t border-border p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {marked.length > 0 ? (
            <Button
              variant="outline"
              className="h-11 flex-1"
              onClick={() => {
                deselectMany(marked);
                setMarked([]);
              }}
            >
              Remover {marked.length} selecionadas
            </Button>
          ) : null}
          <Button variant="ghost" className="h-11 flex-1" onClick={onClear} disabled={selection.length === 0}>
            <Trash2 className="size-4" aria-hidden />
            Limpar seleção
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
