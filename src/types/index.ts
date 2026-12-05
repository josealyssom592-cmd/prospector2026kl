export type LeadStatus =
  | "novo"
  | "contatado"
  | "respondeu"
  | "interessado"
  | "negociacao"
  | "fechado"
  | "perdido";

export const LEAD_STATUSES: { value: LeadStatus; label: string }[] = [
  { value: "novo", label: "Novo" },
  { value: "contatado", label: "Contatado" },
  { value: "respondeu", label: "Respondeu" },
  { value: "interessado", label: "Interessado" },
  { value: "negociacao", label: "Negociação" },
  { value: "fechado", label: "Fechado" },
  { value: "perdido", label: "Perdido" },
];

export type ScoreFactor = { label: string; points: number };
export type HistoryEntry = { id: string; date: string; label: string };
export type PublicReview = {
  author: string | null;
  rating: number | null;
  text: string;
};
export type ContactType = "whatsapp" | "ligacao" | "instagram" | "outro";
/** Código ISO 3166-1 alfa-2 do país de destino da prospecção (busca: só SEARCH_COUNTRIES; leads antigos podem ter outros). */
export type ProspectCountry = string;

export type Business = {
  id: string;
  externalId: string;
  placeId: string;
  source: string;
  sourceUrl: string | null;
  mapsUrl: string | null;
  name: string;
  category: string;
  street: string | null;
  houseNumber: string | null;
  neighborhood: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  address: string | null;
  phone: string | null;
  website: string | null;
  /** Link de terceiros (Instagram, WhatsApp, Linktree...) quando não há site próprio. */
  socialUrl?: string | null;
  instagram: string | null;
  /** País do estabelecimento (ex.: "US"), quando identificado. */
  country?: ProspectCountry | null;
  /** E-mail comercial encontrado no site da empresa (leads dos EUA). */
  email?: string | null;

  openingHours: string | null;
  latitude: number;
  longitude: number;
  rating: number | null;
  reviews: number | null;
  photoRefs: string[];
  photoAttributions: string[];
  /** Resumo editorial e avaliações públicas retornados pela fonte de busca, quando disponíveis. */
  description?: string | null;
  publicReviews?: PublicReview[];
  score: number;
  scoreFactors: ScoreFactor[];
};

export type LeadCrm = {
  status: LeadStatus;
  savedAt: string;
  notes: string;
  lastContact: string | null;
  nextFollowUp: string | null;
  history: HistoryEntry[];
  favorite?: boolean;
  tags?: string[];
  nextAction?: string | null;
};

export type Lead = Business & LeadCrm;
export type FollowUp = { id: string; leadId: string; date: string; time: string; label: string; done: boolean };
export type Activity = { id: string; label: string; lead: string; at: string };

export type SaleStatus = "fechada" | "pagamento_pendente" | "cancelada";
export type Sale = {
  id: string;
  clientName: string;
  leadId: string | null;
  service: string;
  totalValue: number;
  receivedValue: number;
  saleDate: string;
  status: SaleStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

export type SavedSearch = {
  id: string;
  category: string;
  city: string;
  state: string;
  /** Localidades extras incluídas explicitamente nesta busca salva. */
  locations?: string[];
  country?: ProspectCountry;
  term?: string;
  query: string;
  at: string;
  results: number;
};

export type SearchCriteria = {
  category: string;
  /** Cidade, bairro ou região principal informada pelo usuário. */
  city: string;
  state: string;
  /** Localidades explícitas que compõem a busca; quando ausente, usa a cobertura estadual planejada. */
  locations?: string[];
  /** Termo opcional para localizar um nome de empresa; nos EUA mantém a cidade. */
  term?: string;
  country?: ProspectCountry;
  limit?: number;
  pageToken?: string;
  /** Deslocamento explícito para explorar o próximo lote de localidades. */
  discoveryOffset?: number;
};

export type SearchOutcome = {
  businesses: Business[];
  total: number;
  truncated: boolean;
  cached: boolean;
  areaLabel: string;
  nextPageToken: string | null;
  /** Diagnóstico da cobertura da busca (consultas, páginas e duplicados removidos). */
  coverage?: {
    queries: number;
    requests: number;
    rawResults: number;
    /** Resultados removidos por já existirem no CRM ou por repetição nesta busca. */
    duplicatesRemoved: number;
    /** Leads existentes removidos da resposta. */
    savedLeadsRemoved?: number;
    /** Repetições dentro dos resultados desta busca. */
    searchDuplicatesRemoved?: number;
    /** Empresas adicionadas após deduplicação nesta etapa. */
    newBusinessesAdded?: number;
    /** Resultados descartados por dados incompletos (sem id, nome ou coordenadas). */
    validationDiscarded?: number;
    /** Resultados descartados por pertencerem a outro país que não o destino. */
    otherCountryDiscarded?: number;
    /** Resultados descartados por limite geográfico, quando há filtro de raio. */
    outsideRadiusRemoved?: number;
    /** Há novas localidades programadas para o próximo lote. */
    hasMoreAreas?: boolean;
    /** Localidades efetivamente consultadas neste lote (não representa cobertura total). */
    areasSearched?: string[];
    /** Quantidade de localidades ainda não consultadas no plano atual. */
    pendingAreas?: number;
    notes: string[];
  };
};
