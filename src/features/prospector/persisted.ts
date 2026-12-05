import type { Activity, Business, FollowUp, Lead, Sale, SavedSearch } from "@/types";

/** Dados de trabalho do Prospector (carteira, CRM, vendas e preferências do usuário). */
export type Persisted = {
  leads: Lead[];
  followUps: FollowUp[];
  activities: Activity[];
  savedSearches: SavedSearch[];
  sales: Sale[];
  monthlySalesGoal: number;
  /** Seleção temporária de empresas (persiste entre pesquisas e recarregamentos). */
  selection: Business[];
  /** includeCompany: o nome da empresa do usuário só entra nas mensagens quando ele marcar (padrão: não). */
  profile: { personalName: string; companyName: string; includeCompany?: boolean };
  /** E-mails preenchidos manualmente, por empresa (a busca de POIs não retorna e-mail). */
  emails: Record<string, string>;
};

export const emptyState: Persisted = {
  leads: [],
  followUps: [],
  activities: [],
  savedSearches: [],
  sales: [],
  monthlySalesGoal: 0,
  selection: [],
  profile: { personalName: "", companyName: "" },
  emails: {},
};

export function parsePersisted(raw: string | null): Persisted {
  if (!raw) return emptyState;
  try {
    const parsed = JSON.parse(raw) as Partial<Persisted>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return emptyState;

    // Dados antigos ou parcialmente gravados não podem derrubar a aplicação inteira.
    // Cada coleção é validada separadamente para preservar o que ainda estiver íntegro.
    return {
      leads: Array.isArray(parsed.leads) ? parsed.leads : [],
      followUps: Array.isArray(parsed.followUps) ? parsed.followUps : [],
      activities: Array.isArray(parsed.activities) ? parsed.activities : [],
      savedSearches: Array.isArray(parsed.savedSearches) ? parsed.savedSearches : [],
      sales: Array.isArray(parsed.sales) ? parsed.sales : [],
      monthlySalesGoal: typeof parsed.monthlySalesGoal === "number" && Number.isFinite(parsed.monthlySalesGoal) && parsed.monthlySalesGoal >= 0 ? parsed.monthlySalesGoal : 0,
      selection: Array.isArray(parsed.selection) ? parsed.selection : [],
      profile: parsed.profile && typeof parsed.profile === "object"
        ? {
            personalName: typeof parsed.profile.personalName === "string" ? parsed.profile.personalName : "",
            companyName: typeof parsed.profile.companyName === "string" ? parsed.profile.companyName : "",
            ...(parsed.profile.includeCompany === true ? { includeCompany: true } : {}),
          }
        : { personalName: "", companyName: "" },
      emails: parsed.emails && typeof parsed.emails === "object" && !Array.isArray(parsed.emails)
        ? Object.fromEntries(Object.entries(parsed.emails).filter(([, v]) => typeof v === "string"))
        : {},
    };
  } catch {
    return emptyState;
  }
}
