import { toast } from "sonner";
import { withRequestTimeout } from "./request-timeout";
import { updateContinuations } from "./continuation";
import { isEstablishmentContacted } from "./establishment-identity";
import { isContacted, readContacted, registerContacted } from "./contacted";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { businessSearchRepository } from "./repository";

type SearchErrorCode = "vazio" | "amplo" | "timeout" | "rate-limit" | "rede" | "local" | "config" | "permissao" | "limite";

import type {
  Activity,
  Business,
  ContactType,
  FollowUp,
  Lead,
  LeadStatus,
  Sale,
  SavedSearch,
  SearchCriteria,
  SearchOutcome,
} from "@/types";

const STORAGE_KEY = "prospector:v1";
const CLIENT_TIMEOUT_MS = 90_000;

type Persisted = {
  leads: Lead[];
  followUps: FollowUp[];
  activities: Activity[];
  savedSearches: SavedSearch[];
  sales: Sale[];
  monthlySalesGoal: number;
  /** Seleção temporária de empresas (persiste entre pesquisas e recarregamentos). */
  selection: Business[];
  profile: { personalName: string; companyName: string };
  /** E-mails preenchidos manualmente, por empresa (a busca de POIs não retorna e-mail). */
  emails: Record<string, string>;
};

export type BatchSaveOptions = { tag?: string | undefined; status?: LeadStatus | undefined };
export type BatchSaveResult = {
  selected: number;
  created: number;
  duplicates: number;
  failed: { id: string; name: string }[];
};

/** Chave de deduplicação: Place ID quando existir; senão nome + endereço + cidade + telefone. */
export function dedupeKey(b: Business) {
  const place = b.placeId || b.externalId || b.id;
  if (place) return `place:${place}`;
  return `mix:${[b.name, b.address, b.city, b.phone].map((v) => (v ?? "").toLowerCase().trim()).join("|")}`;
}


type SearchState = {
  status: "idle" | "loading" | "success" | "error";
  results: Business[];
  outcome: SearchOutcome | null;
  error: { code: SearchErrorCode; message: string; detail?: string } | null;
  criteria: SearchCriteria | null;
};

type Store = {
  leads: Lead[];
  followUps: FollowUp[];
  activities: Activity[];
  savedSearches: SavedSearch[];
  sales: Sale[];
  monthlySalesGoal: number;
  createSale: (sale: Omit<Sale, "id" | "createdAt" | "updatedAt">) => void;
  updateSale: (id: string, sale: Omit<Sale, "id" | "createdAt" | "updatedAt">) => void;
  deleteSale: (id: string) => void;
  setMonthlySalesGoal: (value: number) => void;
  search: SearchState;
  runSearch: (criteria: SearchCriteria, append?: boolean) => Promise<void>;
  loadMore: () => Promise<void>;
  loadingMore: boolean;
  clearSearch: () => void;

  openId: string | null;
  openedBusiness: Business | Lead | null;
  openLead: (leadOrId: string | Business | Lead | null) => void;
  findById: (id: string) => Business | Lead | undefined;
  isSaved: (id: string) => boolean;
  sourceName: string;
  saveLead: (business: Business) => void;
  importLeads: (incoming: Lead[]) => { created: number; duplicates: number };
  removeLead: (id: string) => void;
  setStatus: (id: string, status: LeadStatus) => void;
  setNotes: (id: string, notes: string) => void;
  registerContact: (id: string, type: ContactType, note: string) => void;
  logHistory: (id: string, label: string) => void;
  completeFollowUp: (id: string) => void;
  createFollowUp: (leadId: string, label: string, date: string) => void;
  toggleFavorite: (id: string) => void;
  setNextAction: (id: string, action: string) => void;
  setTags: (id: string, tags: string[]) => void;
  removeSavedSearch: (id: string) => void;

  /** Seleção múltipla temporária. */
  selection: Business[];
  isSelected: (id: string) => boolean;
  toggleSelected: (business: Business) => void;
  selectMany: (businesses: Business[]) => void;
  deselectMany: (ids: string[]) => void;
  clearSelection: () => void;
  saveSelected: (options?: BatchSaveOptions) => BatchSaveResult;
  profile: Persisted["profile"];
  setProfile: (profile: Persisted["profile"]) => void;
  emailOf: (business: Business) => string;
  setEmail: (business: Business, email: string) => void;
};

const StoreContext = createContext<Store | null>(null);

const emptyState: Persisted = {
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

function parsePersisted(raw: string | null): Persisted {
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
function load(): Persisted {
  if (typeof window === "undefined") return emptyState;
  return parsePersisted(window.localStorage.getItem(STORAGE_KEY));
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function stamp() {
  return new Date().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

export function ProspectorProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Persisted>(emptyState);
  const [hydrated, setHydrated] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [openedBusiness, setOpenedBusiness] = useState<Business | Lead | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const [search, setSearch] = useState<SearchState>({
    status: "idle",
    results: [],
    outcome: null,
    error: null,
    criteria: null,
  });

  useEffect(() => {
    setState(load());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { toast.error("Não foi possível salvar neste navegador. Exporte um backup antes de fechar a página."); }
  }, [state, hydrated]);

  // Toda empresa abordada entra no registro permanente (nunca é removida dele).
  useEffect(() => {
    if (!hydrated) return;
    registerContacted(state.leads.filter((l) => l.status !== "novo" || !!l.lastContact));
  }, [state.leads, hydrated]);
  const runSearchRef = useRef<(c: SearchCriteria, append?: boolean, fill?: number) => Promise<void>>(async () => {});
  const continuationQueue = useRef<SearchCriteria[]>([]);
  const searchGeneration = useRef(0);

  const pushActivity = useCallback((label: string, lead: string) => {
    setState((prev) => ({
      ...prev,
      activities: [{ id: `${Date.now()}-${Math.random()}`, label, lead, at: stamp() }, ...prev.activities].slice(0, 20),
    }));
  }, []);

  const patchLead = useCallback((id: string, patch: (lead: Lead) => Lead) => {
    setState((prev) => ({ ...prev, leads: prev.leads.map((l) => (l.id === id ? patch(l) : l)) }));
  }, []);

  const historyEntry = (label: string) => ({ id: `${Date.now()}-${Math.random()}`, date: stamp(), label });

  const runSearch = useCallback(async (criteria: SearchCriteria, append = false, fill = 0) => {
    if (!append) { searchGeneration.current++; continuationQueue.current = []; }
    const generation = searchGeneration.current;
    if (append) setLoadingMore(true);
    else setSearch({ status: "loading", results: [], outcome: null, error: null, criteria });

    let result: Awaited<ReturnType<typeof businessSearchRepository.search>>;
    try {
      // Rede de segurança: nenhuma busca pode ficar carregando para sempre.
      result = await withRequestTimeout(businessSearchRepository.search(criteria), CLIENT_TIMEOUT_MS);
    } catch (error) {
      if (generation !== searchGeneration.current) return;
      const timeout = /demorou|timeout/i.test((error as Error)?.message ?? "");
      setLoadingMore(false);
      setSearch((prev) => ({
        // Uma falha ao continuar não descarta nem esconde os resultados já exibidos.
        status: append && prev.results.length ? "success" : "error",
        results: append ? prev.results : [],
        outcome: append && prev.outcome ? {
          ...prev.outcome,
          truncated: true,
          ...(prev.outcome.coverage ? { coverage: { ...prev.outcome.coverage, notes: [...prev.outcome.coverage.notes, "Busca parcial: não foi possível carregar o próximo lote."] } } : {}),
        } : null,
        error: append && prev.results.length ? null : {
          code: timeout ? "timeout" : "rede",
          message: timeout
            ? "A pesquisa demorou mais que o esperado."
            : "Não foi possível consultar o TomTom.",
          detail: (error as Error)?.message,
        },
        criteria,
      }));
      return;
    } finally {
      if (generation === searchGeneration.current) setLoadingMore(false);
    }

    if (generation !== searchGeneration.current) return;
    if (!result.ok) {
      setSearch((prev) => ({
        status: append && prev.results.length ? "success" : "error",
        results: append ? prev.results : [],
        outcome: append && prev.outcome ? {
          ...prev.outcome,
          truncated: true,
          ...(prev.outcome.coverage ? { coverage: { ...prev.outcome.coverage, notes: [...prev.outcome.coverage.notes, `Busca parcial: ${result.message}`] } } : {}),
        } : null,
        error: append && prev.results.length ? null : {
          code: result.ok ? "rede" : result.code,
          message: result.ok ? "" : result.message,
          ...(!result.ok && result.detail ? { detail: result.detail } : {}),
        },
        criteria,
      }));
      return;
    }

    // Exclui leads já salvos (inclusive os que não estão visíveis) e resultados repetidos.
    const contactedSet = readContacted();
    const legacyQuick = typeof window !== "undefined" && window.location.pathname === "/rapido";
    const savedLeads = typeof window !== "undefined" ? parsePersisted(window.localStorage.getItem(STORAGE_KEY)).leads : state.leads;
    const normalizeIdentity = (value: string | null | undefined) => (value ?? "").normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const savedKeys = new Set(savedLeads.flatMap((lead) => [lead.placeId || lead.externalId ? `id:${lead.placeId || lead.externalId}` : "", lead.phone ? `phone:${normalizeIdentity(lead.phone)}` : "", lead.website ? `site:${normalizeIdentity(lead.website)}` : "", lead.name && lead.address ? `name-address:${normalizeIdentity(lead.name)}|${normalizeIdentity(lead.address)}` : ""].filter(Boolean)));
    const seenKeys = new Set<string>();
    let savedLeadsRemoved = 0;
    let searchDuplicatesRemoved = 0;
    const fresh = result.outcome.businesses.filter((b) => {
      const keys = [b.placeId || b.externalId ? `id:${b.placeId || b.externalId}` : "", b.phone ? `phone:${normalizeIdentity(b.phone)}` : "", b.website ? `site:${normalizeIdentity(b.website)}` : "", b.name && b.address ? `name-address:${normalizeIdentity(b.name)}|${normalizeIdentity(b.address)}` : ""].filter(Boolean);
      const alreadySaved = keys.some((key) => savedKeys.has(key)) || (legacyQuick ? isContacted(b, contactedSet) : isEstablishmentContacted(b, contactedSet));
      if (alreadySaved) {
        savedLeadsRemoved += 1;
        return false;
      }
      if (keys.some((key) => seenKeys.has(key))) {
        searchDuplicatesRemoved += 1;
        return false;
      }
      keys.forEach((key) => seenKeys.add(key));
      return true;
    });
    const hidden = result.outcome.businesses.length - fresh.length;
    const outcome = {
      ...result.outcome,
      businesses: fresh,
      ...(result.outcome.coverage
        ? { coverage: { ...result.outcome.coverage, duplicatesRemoved: result.outcome.coverage.duplicatesRemoved + searchDuplicatesRemoved, savedLeadsRemoved, searchDuplicatesRemoved, newBusinessesAdded: fresh.length, notes: hidden ? [...result.outcome.coverage.notes, `${hidden} empresa(s) já salva(s) ou repetida(s) removida(s).`] : result.outcome.coverage.notes } }
        : {}),
    };
    continuationQueue.current = updateContinuations(continuationQueue.current, criteria, outcome);
    setSearch((prev) => {
      const results = append ? [...prev.results, ...outcome.businesses] : outcome.businesses;
      const seen = new Set<string>();
      const unique = results.filter((b) => (seen.has(b.id) ? false : (seen.add(b.id), true)));
      const previousCoverage = append ? prev.outcome?.coverage : undefined;
      const coverage = previousCoverage && outcome.coverage
        ? {
            ...outcome.coverage,
            queries: previousCoverage.queries + outcome.coverage.queries,
            requests: previousCoverage.requests + outcome.coverage.requests,
            rawResults: previousCoverage.rawResults + outcome.coverage.rawResults,
            duplicatesRemoved: previousCoverage.duplicatesRemoved + outcome.coverage.duplicatesRemoved,
            savedLeadsRemoved: (previousCoverage.savedLeadsRemoved ?? 0) + (outcome.coverage.savedLeadsRemoved ?? 0),
            searchDuplicatesRemoved: (previousCoverage.searchDuplicatesRemoved ?? 0) + (outcome.coverage.searchDuplicatesRemoved ?? 0),
            newBusinessesAdded: (previousCoverage.newBusinessesAdded ?? 0) + (outcome.coverage.newBusinessesAdded ?? 0),
            outsideRadiusRemoved: (previousCoverage.outsideRadiusRemoved ?? 0) + (outcome.coverage.outsideRadiusRemoved ?? 0),
            areasSearched: [...new Set([...(previousCoverage.areasSearched ?? []), ...(outcome.coverage.areasSearched ?? [])])],
            notes: [...previousCoverage.notes, ...outcome.coverage.notes],
          }
        : outcome.coverage;
      return {
        status: "success",
        results: unique,
        outcome: { ...outcome, total: unique.length, nextPageToken: continuationQueue.current.length ? "pending" : null, ...(coverage ? { coverage } : {}) },
        error: null,
        criteria,
      };
    });

    // Continue automaticamente por páginas vazias ou preenchidas somente por leads salvos.
    // O token avança pelo total informado pela fonte, evitando repetir a mesma página.
    if (fresh.length === 0 && outcome.nextPageToken) {
      await runSearchRef.current({ ...criteria, pageToken: outcome.nextPageToken }, true, fill + 1);
    } else if (hidden > 0 && outcome.nextPageToken && fill < 3) {
      // Reposição adicional limitada para não esconder oportunidades atrás de leads já salvos.
      await runSearchRef.current({ ...criteria, pageToken: outcome.nextPageToken }, true, fill + 1);
    }
    if (append) return;
    setState((prev) => ({
      ...prev,
      savedSearches: [
        {
          id: `${Date.now()}`,
          category: criteria.category,
          city: criteria.city,
          state: criteria.state,
          ...(criteria.locations?.length ? { locations: criteria.locations } : {}),
          country: criteria.country ?? "BR",
          ...(criteria.term ? { term: criteria.term } : {}),
          query: criteria.term ? `${criteria.category} · ${criteria.term} em ${criteria.locations?.join(" · ") || criteria.city || criteria.state}` : `${criteria.category} em ${criteria.locations?.join(" · ") || criteria.city || criteria.state}`,
          at: stamp(),
          results: outcome.total,
        },
        ...prev.savedSearches.filter(
          (s) => !(s.category === criteria.category && s.city === criteria.city && s.state === criteria.state && (s.country ?? "BR") === (criteria.country ?? "BR")),
        ),
      ].slice(0, 15),
    }));
  }, []);

  runSearchRef.current = runSearch;

  const loadMore = useCallback(async () => {
    const next = continuationQueue.current[0];
    if (!next || loadingMore) return;
    await runSearch(next, true);
  }, [search.outcome, search.criteria, loadingMore, runSearch]);


  const value = useMemo<Store>(() => {
    const { leads, followUps, activities, savedSearches, sales, monthlySalesGoal, selection, profile, emails } = state;
    const selectedIds = new Set(selection.map((b) => b.id));
    return {
      leads,
      followUps,
      activities,
      savedSearches,
      sales,
      monthlySalesGoal,
      createSale: (sale) => {
        const now = new Date().toISOString();
        setState((prev) => ({
          ...prev,
          sales: [{ ...sale, id: `sale-${Date.now()}-${Math.random().toString(36).slice(2)}`, createdAt: now, updatedAt: now }, ...prev.sales],
          activities: [{ id: `sale-${Date.now()}`, label: "Venda registrada", lead: sale.clientName, at: stamp() }, ...prev.activities].slice(0, 20),
        }));
      },
      updateSale: (id, sale) => setState((prev) => ({
        ...prev,
        sales: prev.sales.map((item) => item.id === id ? { ...item, ...sale, updatedAt: new Date().toISOString() } : item),
      })),
      deleteSale: (id) => setState((prev) => ({ ...prev, sales: prev.sales.filter((sale) => sale.id !== id) })),
      setMonthlySalesGoal: (value) => setState((prev) => ({ ...prev, monthlySalesGoal: Math.max(0, value) })),
      selection,
      profile,
      setProfile: (nextProfile) => setState((prev) => ({ ...prev, profile: nextProfile })),
      emailOf: (business) => (emails[business.id] ?? business.email ?? "").trim(),
      setEmail: (business, email) =>
        setState((prev) => ({
          ...prev,
          emails: { ...prev.emails, [business.id]: email },
          leads: prev.leads.map((l) => (l.id === business.id ? { ...l, email: email.trim() || null } : l)),
        })),
      isSelected: (id) => selectedIds.has(id),
      toggleSelected: (business) =>
        setState((prev) => {
          const key = dedupeKey(business);
          const exists = prev.selection.some((b) => b.id === business.id || dedupeKey(b) === key);
          return {
            ...prev,
            selection: exists
              ? prev.selection.filter((b) => b.id !== business.id && dedupeKey(b) !== key)
              : [...prev.selection, business],
          };
        }),
      selectMany: (businesses) =>
        setState((prev) => {
          const keys = new Set(prev.selection.map(dedupeKey));
          const add: Business[] = [];
          for (const b of businesses) {
            const key = dedupeKey(b);
            if (keys.has(key)) continue;
            keys.add(key);
            add.push(b);
          }
          return add.length ? { ...prev, selection: [...prev.selection, ...add] } : prev;
        }),
      deselectMany: (ids) => {
        const remove = new Set(ids);
        setState((prev) => ({ ...prev, selection: prev.selection.filter((b) => !remove.has(b.id)) }));
      },
      clearSelection: () => setState((prev) => ({ ...prev, selection: [] })),
      saveSelected: (options) => {
        const status: LeadStatus = options?.status ?? "novo";
        const tag = options?.tag?.trim();
        const existing = new Set(leads.map(dedupeKey));
        const created: Lead[] = [];
        let duplicates = 0;
        const failed: { id: string; name: string }[] = [];

        for (const business of selection) {
          try {
            const key = dedupeKey(business);
            if (existing.has(key)) {
              duplicates += 1;
              continue;
            }
            existing.add(key);
            created.push({
              ...business,
              status,
              savedAt: stamp(),
              notes: "",
              lastContact: null,
              nextFollowUp: null,
              ...(tag ? { tags: [tag] } : {}),
              history: [
                {
                  id: `${Date.now()}-${Math.random()}`,
                  date: stamp(),
                  label: "Lead salvo em lote a partir do TomTom",
                },
              ],
            });
          } catch {
            failed.push({ id: business.id, name: business.name });
          }
        }

        if (created.length) {
          // Uma única gravação em lote — sem requisições por empresa.
          setState((prev) => {
            const known = new Set(prev.leads.map(dedupeKey));
            const fresh = created.filter((l) => !known.has(dedupeKey(l)));
            return {
              ...prev,
              leads: [...fresh, ...prev.leads],
              selection: prev.selection.filter((b) => failed.some((f) => f.id === b.id)),
              activities: [
                {
                  id: `${Date.now()}-batch`,
                  label: `${fresh.length} leads salvos em lote`,
                  lead: fresh[0]?.name ?? "Leads",
                  at: stamp(),
                },
                ...prev.activities,
              ].slice(0, 20),
            };
          });
        } else {
          setState((prev) => ({
            ...prev,
            selection: prev.selection.filter((b) => failed.some((f) => f.id === b.id)),
          }));
        }

        return { selected: selection.length, created: created.length, duplicates, failed };
      },

      search,
      runSearch,
      loadMore,
      loadingMore,

      clearSearch: () =>
        { searchGeneration.current++; continuationQueue.current=[]; setSearch({ status: "idle", results: [], outcome: null, error: null, criteria: null }); },
      openId,
      openedBusiness,
      openLead: (leadOrId: string | Business | Lead | null) => {
        if (!leadOrId) {
          setOpenId(null);
          setOpenedBusiness(null);
          return;
        }
        if (typeof leadOrId === "string") {
          setOpenId(leadOrId);
          const found =
            leads.find((l) => l.id === leadOrId || l.placeId === leadOrId) ??
            search.results.find((b) => b.id === leadOrId || b.placeId === leadOrId);
          setOpenedBusiness(found ?? null);
        } else {
          setOpenId(leadOrId.id);
          setOpenedBusiness(leadOrId);
        }
      },
      findById: (id: string) => {
        if (openedBusiness && (openedBusiness.id === id || openedBusiness.placeId === id)) {
          return openedBusiness;
        }
        return (
          leads.find((l) => l.id === id || l.placeId === id) ??
          search.results.find((b) => b.id === id || b.placeId === id)
        );
      },
      isSaved: (id) => leads.some((l) => l.id === id),
      sourceName: businessSearchRepository.sourceName,
      importLeads: (incoming) => {
        const known = new Set(leads.map(dedupeKey));
        const fresh = incoming.filter(lead => {
          const key = dedupeKey(lead);
          if (known.has(key)) return false;
          known.add(key); return true;
        });
        setState(prev => ({ ...prev, leads: [...fresh, ...prev.leads] }));
        return { created: fresh.length, duplicates: incoming.length - fresh.length };
      },
      saveLead: (business) => {
        setState((prev) => {
          if (prev.leads.some((l) => l.id === business.id)) return prev;
          const lead: Lead = {
            ...business,
            status: "novo",
            savedAt: stamp(),
            notes: "",
            lastContact: null,
            nextFollowUp: null,
            history: [{ id: `${Date.now()}`, date: stamp(), label: "Lead salvo a partir do TomTom" }],
          };
          return {
            ...prev,
            leads: [lead, ...prev.leads],
            activities: [
              { id: `${Date.now()}-s`, label: "Lead salvo", lead: business.name, at: stamp() },
              ...prev.activities,
            ].slice(0, 20),
          };
        });
      },
      removeLead: (id) =>
        setState((prev) => ({
          ...prev,
          leads: prev.leads.filter((l) => l.id !== id),
          followUps: prev.followUps.filter((f) => f.leadId !== id),
        })),
      setStatus: (id, status) => {
        patchLead(id, (l) => ({
          ...l,
          status,
          history: [historyEntry(`Status alterado para ${status}`), ...l.history],
        }));
        const lead = leads.find((l) => l.id === id);
        if (lead) pushActivity(`Lead movido para ${status}`, lead.name);
      },
      setNotes: (id, notes) => patchLead(id, (l) => ({ ...l, notes })),
      registerContact: (id, type, note) => {
        patchLead(id, (l) => ({
          ...l,
          lastContact: stamp(),
          status: l.status === "novo" ? "contatado" : l.status,
          history: [historyEntry(`Contato registrado (${type})${note ? ` — ${note}` : ""}`), ...l.history],
        }));
        const lead = leads.find((l) => l.id === id);
        if (lead) pushActivity("Contato registrado", lead.name);
      },
      logHistory: (id, label) => patchLead(id, (l) => ({ ...l, history: [historyEntry(label), ...l.history] })),
      completeFollowUp: (id) => {
        setState((prev) => ({
          ...prev,
          followUps: prev.followUps.map((f) => (f.id === id ? { ...f, done: true } : f)),
        }));
        const fu = followUps.find((f) => f.id === id);
        const lead = leads.find((l) => l.id === fu?.leadId);
        pushActivity("Follow-up concluído", lead?.name ?? "Lead");
      },
      createFollowUp: (leadId, label, date) => {
        setState((prev) => ({
          ...prev,
          followUps: [
            ...prev.followUps,
            { id: `f-${Date.now()}`, leadId, date: date || todayISO(), time: "09:00", label, done: false },
          ],
          leads: prev.leads.map((l) => (l.id === leadId ? { ...l, nextFollowUp: date || todayISO() } : l)),
        }));
        const lead = leads.find((l) => l.id === leadId);
        if (lead) pushActivity("Follow-up criado", lead.name);
      },
      toggleFavorite: (id) => patchLead(id, (l) => ({ ...l, favorite: !l.favorite })),
      setNextAction: (id, action) =>
        patchLead(id, (l) => ({
          ...l,
          nextAction: action,
          history: [historyEntry(`Próxima ação: ${action}`), ...l.history],
        })),
      setTags: (id, tags) => patchLead(id, (l) => ({ ...l, tags })),
      removeSavedSearch: (id) =>
        setState((prev) => ({ ...prev, savedSearches: prev.savedSearches.filter((s) => s.id !== id) })),
    };
  }, [state, search, openId, openedBusiness, runSearch, loadMore, loadingMore, patchLead, pushActivity]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useProspector() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useProspector deve ser usado dentro de ProspectorProvider");
  return ctx;
}
