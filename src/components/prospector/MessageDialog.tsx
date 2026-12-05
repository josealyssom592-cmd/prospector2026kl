import { LanguagePicker } from "@/features/prospector/language";
import { Copy, MessageCircle, PhoneCall } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useApproaches } from "@/features/prospector/templates";
import { normalizePhone, whatsappLabel, whatsappLink } from "@/features/prospector/format";
import { useProspector } from "@/features/prospector/store";
import { copyText } from "@/features/prospector/ui";
import type { Business } from "@/types";
import { MessageStatus } from "./MessageStatus";
import { useRouterState } from "@tanstack/react-router";
import { useCountryPreference, setCountryPreference } from "@/features/prospector/preferences";

export function MessageDialog({
  business,
  onOpenChange,
}: {
  business: Business | null;
  onOpenChange: (open: boolean) => void;
}) {
  const { logHistory, isSaved, saveLead, registerContact, profile } = useProspector();
  const approaches = useApproaches();
  const legacy = useRouterState({ select: (state) => state.location.pathname === "/rapido" });
  const country = business?.country ?? "BR";
  const preference = useCountryPreference(country);
  if (!business) return null;
  const messages: Record<string, string> = {};
  const seconds: Record<string, string> = {};
  const selected = approaches.list.some((item) => item.key === preference.style) ? preference.style : "curta";
  for (const a of approaches.list.filter((item) => legacy || item.key === selected)) {
    messages[a.key] = approaches.first(a.key, business, profile);
    seconds[a.key] = approaches.second(a.key, business, profile);
  }
  const contactCountry = legacy ? undefined : business.country;
  const wa = whatsappLink(business.phone, contactCountry);
  const digits = normalizePhone(business.phone, contactCountry);
  const tabs: [string, string][] = approaches.list.map((a) => [a.key, a.label]);

  const ensureSaved = () => {
    if (!isSaved(business.id)) saveLead(business);
  };

  return (
    <Dialog open={!!business} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.5rem)] overflow-y-auto p-4 sm:w-full sm:max-w-xl sm:p-6">
        <DialogHeader>
          <DialogTitle>Abordar empresa</DialogTitle>
          <DialogDescription>{business.name} — escolha o tom da abordagem.</DialogDescription>
        </DialogHeader>
        <LanguagePicker country={country} />
        <Tabs {...(legacy ? { defaultValue: "curta" } : { value: selected, onValueChange: (style: string) => setCountryPreference(country, { style }) })}>
          <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:flex">
            {tabs.map(([key, label]) => (
              <TabsTrigger key={key} value={key} className="min-h-9 sm:flex-1">
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
          {tabs.map(([key]) => (
            <TabsContent key={key} value={key} className="space-y-3">
              <MessageStatus {...approaches.status(key, business, profile)} />
              <p className="text-xs font-semibold text-muted-foreground">1ª mensagem — abertura</p>
              <p className="rounded-md border border-border bg-muted/40 p-3 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                {(messages[key] ?? "")}
              </p>
              <div className="grid gap-2 sm:flex sm:flex-wrap [&_button]:h-11 sm:[&_button]:h-9">

                <Button
                  disabled={!messages[key]}
                  onClick={() => {
                    copyText((messages[key] ?? ""), "Mensagem copiada.");
                    if (isSaved(business.id)) logHistory(business.id, "Mensagem copiada");
                  }}
                >
                  <Copy className="size-4" aria-hidden />
                  Copiar mensagem
                </Button>
                {wa && messages[key] ? (
                  <Button variant="outline" asChild title={whatsappLabel(business.phone, business.country)}>
                    <a
                      href={`${wa}?text=${encodeURIComponent((messages[key] ?? ""))}`}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => {
                        ensureSaved();
                        logHistory(business.id, "WhatsApp aberto (envio não confirmado)");
                      }}
                    >
                      <MessageCircle className="size-4" aria-hidden />
                      Enviar no WhatsApp
                    </a>
                  </Button>
                ) : null}
                {digits ? (
                  <Button variant="outline" asChild>
                    <a
                      href={`tel:+${contactCountry && contactCountry !== "BR" ? "" : "55"}${digits}`}
                      onClick={() => {
                        ensureSaved();
                        logHistory(business.id, "Ligação iniciada (contato não confirmado)");
                      }}
                    >
                      <PhoneCall className="size-4" aria-hidden />
                      Ligar
                    </a>
                  </Button>
                ) : null}
                <Button
                  variant="ghost"
                  onClick={() => {
                    ensureSaved();
                    registerContact(business.id, "outro", "Marcado como contatado");
                  }}
                >
                  Marcar como contatado
                </Button>
              </div>
              <div className="space-y-2 border-t border-border pt-3">
                <p className="text-xs font-semibold text-muted-foreground">
                  2ª mensagem — envie depois que a pessoa responder ("Sim", "Sou eu", "Pois não"...)
                </p>
                <p className="rounded-md border border-border bg-muted/40 p-3 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                  {(seconds[key] ?? "")}
                </p>
                <Button
                  variant="outline"
                  disabled={!seconds[key]}
                  className="h-11 w-full sm:h-9 sm:w-auto"
                  onClick={() => {
                    copyText((seconds[key] ?? ""), "2ª mensagem copiada.");
                    if (isSaved(business.id)) logHistory(business.id, "2ª mensagem copiada");
                  }}
                >
                  <Copy className="size-4" aria-hidden />
                  Copiar 2ª mensagem
                </Button>
              </div>
            </TabsContent>
          ))}
        </Tabs>
        <p className="text-xs text-muted-foreground">
          Revise a mensagem antes de enviar: os dados vêm de uma base pública e podem estar incompletos.
        </p>
      </DialogContent>
    </Dialog>
  );
}
