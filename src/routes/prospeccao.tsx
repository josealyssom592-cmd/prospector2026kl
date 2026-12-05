import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckSquare, Loader2, LogIn, Mail, Map as MapIcon, Search, SlidersHorizontal, Zap } from "lucide-react";
import { useAuth } from "@/features/auth/AuthProvider";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { CreateSiteDialog } from "@/components/prospector/CreateSiteDialog";
import { LeadCard } from "@/components/prospector/LeadCard";
import { SelectionBar, selectionLabel } from "@/components/prospector/SelectionBar";

import { CATEGORY_LABELS } from "@/features/prospector/osmCategories";
import { useProspector } from "@/features/prospector/store";
import { nextBatchAction, RESULT_BATCH, revealMore, stableOrder } from "@/features/prospector/result-batches";
import { searchDemoMode } from "@/features/prospector/repository";
import { EmptyState, PageHeader, SourceNotice } from "@/features/prospector/ui";
import { BRAZILIAN_STATES, STATES } from "@/data/brazil";
import { segmentsForCountry } from "@/data/segments";
import { SearchQuotaBar, useSearchQuota } from "@/features/prospector/SearchQuota";
import { US_CITY_SUGGESTIONS, US_STATES } from "@/data/usa";
import { citiesOf, regionOfCity, regionsOf } from "@/data/geo";
import { GeoCombobox } from "@/components/prospector/GeoCombobox";
import { CategoryPicker } from "@/components/prospector/CategoryPicker";
import { countryConfig, countryFlag, countryName, SEARCH_COUNTRIES, isSearchCountry } from "@/data/countries";
import { searchSelectedCategories } from "@/features/prospector/category-search";
import { selectProspectingCountry, useProspectingPreferences, useCountryPreference, setCountryPreference } from "@/features/prospector/preferences";
import { LanguagePicker } from "@/features/prospector/language";
import { useApproaches } from "@/features/prospector/templates";

function regionLabel(country: string, region: string) {
  return country === "BR" && region in BRAZILIAN_STATES ? `${BRAZILIAN_STATES[region as keyof typeof BRAZILIAN_STATES].name} (${region})` : region;
}
import { ClientOnly } from "@tanstack/react-router";
import type { Business } from "@/types";

// O SDK TomTom é carregado apenas no navegador, depois da hidratação.
const MAP_PREF_KEY = "prospector:map-minimized:v1";
const ResultsMap = lazy(() => import("@/components/prospector/ResultsMap"));

export const Route = createFileRoute("/prospeccao")({
  head: () => ({
    meta: [
      { title: "Prospecção de empresas locais | Prospector" },
      {
        name: "description",
        content:
          "Busque empresas reais por categoria e estado usando dados do TomTom e encontre negócios sem site informado.",
      },
      { property: "og:title", content: "Prospecção de empresas locais | Prospector" },
      {
        property: "og:description",
        content: "Busque empresas por categoria e estado com dados do TomTom.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Prospeccao,
});

const errorHints: Record<string, string> = {
  vazio: "Nenhuma empresa foi encontrada nas áreas consultadas. Tente outro termo, categoria ou estado.",
  amplo: "Informe uma categoria e um estado brasileiro para pesquisar.",
  timeout: "A pesquisa demorou mais que o esperado. Tente novamente.",
  "rate-limit": "Limite de consultas atingido. Aguarde alguns instantes e tente novamente.",
  rede: "Não foi possível realizar a busca. Verifique sua conexão.",
  local: "Revise a localização informada para realizar a busca.",
  config: "A chave do provedor de busca não está configurada ou é inválida.",
  limite: "Limite de pesquisas atingido. Aguarde um minuto e tente novamente.",
  auth: "Entre na sua conta para pesquisar empresas.",
  cursor: "A continuação desta pesquisa expirou. Faça a pesquisa novamente.",
  permissao: "A chave não tem permissão para usar a API Search do TomTom.",
};

type Country = import("@/types").ProspectCountry;

const CITY_EXAMPLE: Partial<Record<Country, string>> = { BR: "Ex.: Pinheiros, São Paulo", PT: "Ex.: Lisboa", IE: "Ex.: Dublin", FR: "Ex.: Paris", IT: "Ex.: Roma", MX: "Ex.: Ciudad de México", ES: "Ex.: Madrid" };
const DEFAULT_STATE: Partial<Record<Country, string>> = { BR: "SP" };
const DEFAULT_CATEGORY: Partial<Record<Country, string>> = { BR: CATEGORY_LABELS[0] ?? "Restaurante" };

/** Somente os 7 destinos permitidos, na ordem definida pelo proprietário. */
const COUNTRY_OPTIONS: readonly Country[] = SEARCH_COUNTRIES;
const defaultCategory = (country: Country) => DEFAULT_CATEGORY[country] ?? segmentsForCountry(country)[0]?.us ?? "";

function parseLocations(city: string, expanded: string) {
  // Vírgulas fazem parte de endereços como "Pinheiros, São Paulo"; use ponto e vírgula ou nova linha para separar locais.
  return [...new Set([city, ...expanded.split(/[;\n]/)].map((value) => value.trim()).filter(Boolean))].slice(0, 30);
}

type FilterProps = {
  idPrefix: string;
  country: Country;
  setCountry: (v: Country) => void;
  city: string;
  setCity: (v: string) => void;
  locationsText: string;
  setLocationsText: (v: string) => void;
  subdivisions: string[];
  setSubdivisions: (v: string[]) => void;
  state: string;
  setState: (v: string) => void;
  onlyNoSite: boolean;
  setOnlyNoSite: (v: boolean) => void;
  onlyPhone: boolean;
  setOnlyPhone: (v: boolean) => void;
  minScore: number;
  setMinScore: (v: number) => void;
};

/** Campos de refinamento — reutilizados no painel desktop e no bottom sheet mobile. */
function FilterFields(p: FilterProps) {
  const isUS = p.country !== "BR";
  const isEU = isUS && p.country !== "US";
  const states: readonly string[] = p.country === "US" ? US_STATES : STATES;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-2">
          <Label>País</Label>
          <Select value={p.country} onValueChange={(v) => p.setCountry(v as Country)}>
            <SelectTrigger className="h-11">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {COUNTRY_OPTIONS.map((c) => (
                <SelectItem key={c} value={c}>
                  {countryFlag(c)} {countryName(c)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${p.idPrefix}-cidade`}>{countryConfig(p.country).divisions.at(-1)}</Label>
          <GeoCombobox
            id={`${p.idPrefix}-cidade`}
            value={p.city}
            placeholder={CITY_EXAMPLE[p.country] ?? "Ex.: centro da cidade"}
            searchPlaceholder="Pesquisar cidade..."
            allowCustom
            clearable
            options={citiesOf(p.country, p.state || undefined).map((c) => ({ value: c.city, label: c.city, hint: regionLabel(p.country, c.region) }))}
            onSelect={(o) => {
              p.setCity(o?.value ?? "");
              const r = o && (o.hint ? citiesOf(p.country).find((c) => c.city === o.value && regionLabel(p.country, c.region) === o.hint)?.region : regionOfCity(p.country, o.value));
              if (r) p.setState(r);
            }}
          />
          <SwipeChips
            label="Deslize para ver cidades"
            active={p.city}
            options={citiesOf(p.country, p.state || undefined).slice(0, 40).map((c) => ({ value: c.city, label: c.city }))}
            onPick={(v) => {
              p.setCity(v);
              const r = regionOfCity(p.country, v);
              if (r && !p.state) p.setState(r);
            }}
          />
          {!isUS ? <p className="text-[11px] leading-relaxed text-muted-foreground">Preencha para buscar só nesta localidade; deixe vazio para usar as cidades planejadas do estado.</p> : null}
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${p.idPrefix}-regiao`}>{countryConfig(p.country).divisions[0]}{isEU ? " (opcional)" : ""}</Label>
          <GeoCombobox
            id={`${p.idPrefix}-regiao`}
            value={p.state}
            placeholder={({ PT: "Ex.: Norte", ES: "Ex.: Cataluña", FR: "Ex.: Occitanie", IT: "Ex.: Lombardia" } as Record<string, string>)[p.country] ?? "Escolha"}
            searchPlaceholder={isEU ? "Pesquisar região..." : "Pesquisar estado..."}
            allowCustom={isEU}
            clearable={isEU}
            options={(isEU ? regionsOf(p.country) : states).map((s) => ({ value: s, label: regionLabel(p.country, s) }))}
            onSelect={(o) => {
              if (!o && !isEU) return;
              const next = o?.value ?? "";
              p.setState(next);
              if (next && p.city && !citiesOf(p.country, next).some((c) => c.city === p.city) && regionOfCity(p.country, p.city)) p.setCity("");
            }}
          />
          <SwipeChips
            label="Deslize para ver estados"
            active={p.state}
            options={(isEU ? regionsOf(p.country) : states).map((s) => ({ value: s, label: isEU ? regionLabel(p.country, s) : s }))}
            onPick={(next) => {
              p.setState(next);
              if (p.city && !citiesOf(p.country, next).some((c) => c.city === p.city) && regionOfCity(p.country, p.city)) p.setCity("");
            }}
          />
          {!isUS ? <p className="text-[11px] text-muted-foreground">Sem cidade, a busca percorre até 10 cidades principais do estado, uma por vez, conforme você rola. Conta como 1 pesquisa.</p> : null}
        </div>
      </div>

      {isEU ? <div className="grid gap-3 sm:grid-cols-2">{countryConfig(p.country).divisions.slice(1, -1).map((label, index) => <div className="space-y-2" key={label}><Label htmlFor={`${p.idPrefix}-division-${index}`}>{label} (opcional)</Label><Input id={`${p.idPrefix}-division-${index}`} className="h-11" value={p.subdivisions[index] ?? ""} onChange={(event) => { const next = [...p.subdivisions]; next[index] = event.target.value; p.setSubdivisions(next); }} /></div>)}</div> : null}
      {(
        <div className="space-y-2 border-t border-border pt-4">
          <Label htmlFor={`${p.idPrefix}-locais`}>Expandir para localidades específicas</Label>
          <Input
            id={`${p.idPrefix}-locais`}
            className="h-11"
            value={p.locationsText}
            onChange={(e) => p.setLocationsText(e.target.value)}
            placeholder={p.country === "BR" ? "Ex.: Vila Madalena, São Paulo; Osasco; Taboão da Serra" : "Localidades separadas por ponto e vírgula"}
          />
          <p className="text-[11px] leading-relaxed text-muted-foreground">Separe por ponto e vírgula ou quebra de linha. Somente os locais exibidos aqui serão incluídos (até 10); a busca avança um local por vez, conforme você rola, como 1 pesquisa.</p>
        </div>
      )}

      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center sm:gap-5">
        <label className="flex min-h-11 items-center gap-3 text-sm text-foreground">
          <Checkbox checked={p.onlyNoSite} onCheckedChange={(v) => p.setOnlyNoSite(v === true)} />
          Somente sem site informado
        </label>
        <label className="flex min-h-11 items-center gap-3 text-sm text-foreground">
          <Checkbox checked={p.onlyPhone} onCheckedChange={(v) => p.setOnlyPhone(v === true)} />
          Somente com telefone
        </label>
        <label className="flex min-h-11 items-center gap-3 text-sm text-foreground">
          Score mínimo
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            max={100}
            value={p.minScore}
            onChange={(e) => p.setMinScore(Number(e.target.value) || 0)}
            className="h-11 w-24"
          />
        </label>
      </div>
    </div>
  );
}


function Prospeccao() {
  const { signOut } = useAuth();
  const {
    search,
    runSearch,
    loadMore,
    loadingMore,
    loadMoreError,
    searchSession,
    savedSearches,
    removeSavedSearch,
    openLead,
    selection,
    isSelected,
    selectMany,
    deselectMany,
    emailOf,
  } = useProspector();

  const [query, setQuery] = useState("");
  // Preferência antiga fora dos 7 destinos permitidos volta para o Brasil.
  const preferredCountry = useProspectingPreferences().country;
  const country: Country = isSearchCountry(preferredCountry) ? preferredCountry : "BR";
  const preference = useCountryPreference(country);
  const approaches = useApproaches();
  const [categories, setCategories] = useState<string[]>([defaultCategory("BR")]);
  const [searchingCategories, setSearchingCategories] = useState(false);
  const [categoryProgress, setCategoryProgress] = useState("");
  const busy = searchingCategories || search.status === "loading" || loadingMore;
  const loadSentinelRef = useRef<HTMLDivElement | null>(null);
  const [city, setCity] = useState("");
  const [locationsText, setLocationsText] = useState("");
  const [subdivisions, setSubdivisions] = useState<string[]>([]);
  useEffect(() => { setCategories([defaultCategory(country)]); setState(DEFAULT_STATE[country] ?? ""); setCity(""); setLocationsText(""); setSubdivisions([]); setQuery(""); }, [country]);
  const [state, setState] = useState(DEFAULT_STATE["BR"] ?? "SP");
  const [onlyNoSite, setOnlyNoSite] = useState(false);
  const [onlyPhone, setOnlyPhone] = useState(false);
  const [minScore, setMinScore] = useState(0);
  const [siteFor, setSiteFor] = useState<Business | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Preferência do mapa: fica salva neste navegador e só muda quando o usuário clica.
  const [mapMinimized, setMapMinimizedState] = useState(true);
  useEffect(() => {
    const saved = window.localStorage.getItem(MAP_PREF_KEY);
    setMapMinimizedState(saved === null ? window.matchMedia("(max-width: 767px)").matches : saved === "1");
  }, []);
  const toggleMap = () =>
    setMapMinimizedState((v) => {
      window.localStorage.setItem(MAP_PREF_KEY, v ? "0" : "1");
      return !v;
    });


  // Trocar o país troca também as listas de cidades/estados e a categoria padrão.
  const setCountry = (next: Country) => {
    if (!isSearchCountry(next) || next === country) return;
    selectProspectingCountry(next);
    setSubdivisions([]);
    setCategories([defaultCategory(next)]);
    setState(DEFAULT_STATE[next] ?? "");
    setCity("");
    setLocationsText("");
    setQuery("");
  };

  // Fora do Brasil, todos os países usam a busca estruturada por cidade.
  const isUS = country !== "BR";

  const quota = useSearchQuota();
  // Lotes de 30: revela o que já chegou; só pede a próxima página real da mesma pesquisa
  // (sem nova unidade de cota) quando os recebidos acabam. A ordem entre páginas é estável.
  const [limit, setLimit] = useState(RESULT_BATCH);
  const rankRef = useRef(new Map<string, number>());
  const results = useMemo(() => {
    const filtered = search.results
      .filter((b) => (onlyNoSite ? !b.website : true))
      .filter((b) => (onlyPhone ? !!b.phone : true))
      .filter((b) => b.score >= minScore);
    return stableOrder(filtered, rankRef.current, (a, b) => Number(!!a.website) - Number(!!b.website) || b.score - a.score);
  }, [search.results, onlyNoSite, onlyPhone, minScore]);
  useEffect(() => {
    rankRef.current = new Map();
    setLimit(RESULT_BATCH);
  }, [searchSession, onlyNoSite, onlyPhone, minScore]);
  const hasMorePages = search.status === "success" && !!search.outcome?.nextPageToken;
  const batchAction = nextBatchAction({ visible: Math.min(limit, results.length), available: results.length, hasMorePages, loading: loadingMore, error: !!loadMoreError });
  const continueList = useCallback(() => {
    if (batchAction === "reveal") setLimit((n) => revealMore(n, results.length));
    else if (batchAction === "fetch") void loadMore();
  }, [batchAction, results.length, loadMore]);
  useEffect(() => {
    const sentinel = loadSentinelRef.current;
    if (!sentinel || search.status !== "success" || (batchAction !== "reveal" && batchAction !== "fetch")) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) continueList();
    }, { rootMargin: "400px 0px" });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [continueList, batchAction, search.status]);

  const allVisibleSelected = results.length > 0 && results.every((b) => isSelected(b.id));

  const filterProps: FilterProps = {
    idPrefix: "desktop",
    country,
    setCountry,
    city,
    setCity,
    locationsText,
    setLocationsText,
    state,
    setState,
    subdivisions,
    setSubdivisions,
    onlyNoSite,
    setOnlyNoSite,
    onlyPhone,
    setOnlyPhone,
    minScore,
    setMinScore,
  };

  const activeFilters = [onlyNoSite, onlyPhone, minScore > 0].filter(Boolean).length;

  const selectedLocations = useMemo(() => parseLocations(city, locationsText), [city, locationsText]);
  const buildCriteria = (nextCategory = categories[0] ?? "") => ({
    category: nextCategory,
    city: isUS ? [...subdivisions, city].filter(Boolean).join(", ") : city,
    state,
    ...(selectedLocations.length ? { locations: isUS ? selectedLocations.map((location) => [...subdivisions, location].filter(Boolean).join(", ")) : selectedLocations } : {}),
    ...(query.trim() ? { term: query.trim() } : {}),
    ...(isUS ? { country } : {}),
  });

  const startSearch = async () => {
    if (busy || !categories.length || quota.blocked) return;
    if (isUS && !city.trim() && !state.trim() && !subdivisions.some((value) => value.trim()) && !selectedLocations.length) {
      setFiltersOpen(true);
      return;
    }
    setFiltersOpen(false);
    setSearchingCategories(true);
    const { category: _category, ...location } = buildCriteria();
    try {
      await searchSelectedCategories(categories, location, runSearch, (current, total) => {
        setCategoryProgress(`Categoria ${current} de ${total}`);
      });
    } finally {
      setSearchingCategories(false);
      setCategoryProgress("");
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    void startSearch();
  };

  return (
    <div className={selection.length > 0 ? "space-y-5 pb-40 lg:pb-28" : "space-y-5"}>
      <PageHeader
        title="Prospecção"
        subtitle="Encontre empresas reais e identifique oportunidades comerciais."
      />
      {searchDemoMode ? (
        <div
          role="status"
          className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200"
        >
          <strong className="font-semibold">Modo demonstração.</strong> A busca está mostrando empresas fictícias
          (nome com “[DEMO]”), geradas neste computador, sem consultar o TomTom. Não existem e não devem ser
          contatadas. Disponível só no ambiente de desenvolvimento.
        </div>
      ) : null}

      <datalist id="cidades-eua">
        {US_CITY_SUGGESTIONS.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>

      <Card className="relative gap-5 overflow-hidden border-border/80 p-4 shadow-sm sm:p-5">
        <div className="absolute inset-x-0 top-0 h-0.5 bg-primary/70" />
        <form onSubmit={submit} className="space-y-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center justify-between gap-3"><Label htmlFor="busca" className="font-semibold">O que você procura?</Label><span className="hidden rounded-full bg-primary/8 px-2.5 py-1 text-[11px] font-semibold text-primary sm:inline-flex">Pesquisa inteligente</span></div>
              <Input
                id="busca"
                data-global-search
                enterKeyHint="search"
                className="h-12 bg-background text-base shadow-sm"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Nome ou termo opcional: Ex.: São Jorge Barbearia"
              />
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-12 flex-1 md:hidden"
                onClick={() => setFiltersOpen(true)}
              >
                <SlidersHorizontal className="size-4" aria-hidden />
                Filtros{activeFilters > 0 ? ` (${activeFilters})` : ""}
              </Button>
              <Button type="submit" className="h-12 flex-1 px-5 lg:flex-none" disabled={busy || !categories.length}>
                {busy ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Search className="size-4" aria-hidden />
                )}
                Buscar
              </Button>
            </div>
          </div>

          <div className="hidden border-t border-border pt-5 md:block">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Refine sua busca</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">Defina a localização e os critérios dos estabelecimentos.</p>
              </div>
              <p className="text-xs text-muted-foreground">Atalho: Ctrl+K foca a pesquisa.</p>
            </div>
            <FilterFields {...filterProps} />
          </div>
        </form>
      </Card>

      <Card className="gap-4 border-border/80 p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-foreground">Categorias → Empresas</h2>
            <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
              Selecione um segmento para pesquisar empresas com potencial para uma presença digital. Os resultados sem site informado recebem prioridade.
            </p>
          </div>
        </div>
        {query.trim() ? <p role="status" className="rounded-xl border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-foreground">A pesquisa usará o termo <strong>“{query.trim()}”</strong>. As categorias selecionadas não entram nesta pesquisa; apague o termo para pesquisar por categorias.</p> : null}
        <div className={query.trim() ? "opacity-60" : undefined}><CategoryPicker key={country} country={country} selected={categories} onChange={setCategories} multiple includeLegacy disabled={busy} /></div>
        <div className="flex flex-wrap items-center gap-3">
          <Select value={preference.style} onValueChange={(style) => setCountryPreference(country, { style })}>
            <SelectTrigger aria-label="Tipo de abordagem" className="w-full sm:w-56"><SelectValue placeholder="Tipo de abordagem" /></SelectTrigger>
            <SelectContent>{approaches.list.map((item) => <SelectItem key={item.key} value={item.key}>{item.label}</SelectItem>)}</SelectContent>
          </Select>
          <LanguagePicker country={country} />
        </div>
        <SearchQuotaBar quota={quota} selectedCategories={categories.length} />
        <Button disabled={!categories.length || busy || quota.blocked} onClick={() => void startSearch()} className="h-auto min-h-11 whitespace-normal"><Search className="size-4 shrink-0" />Buscar empresas</Button>
        {searchingCategories ? <p role="status" className="text-sm text-muted-foreground">{categoryProgress}</p> : null}
        {isUS && !city.trim() && !state.trim() ? (
          <p className="rounded-md bg-muted/70 px-3 py-2 text-xs text-muted-foreground">Informe a cidade nos filtros para pesquisar o segmento.</p>
        ) : null}
      </Card>

      <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
        <SheetContent side="bottom" className="flex h-[92dvh] max-h-[92dvh] flex-col gap-0 rounded-t-2xl p-0 md:hidden">
          <SheetHeader className="shrink-0 border-b border-border p-4 pr-14 text-left">
            <SheetTitle>Filtros</SheetTitle>
          </SheetHeader>
          <div className="min-h-0 w-full flex-1 overflow-y-auto overflow-x-hidden overscroll-contain p-4 [&_.space-y-2]:min-w-0 [&>*]:min-w-0">
            <FilterFields {...filterProps} idPrefix="mobile" />
          </div>
          <div className="flex shrink-0 gap-2 border-t border-border bg-card p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <Button
              variant="outline"
              className="h-12 flex-1"
              onClick={() => {
                setOnlyNoSite(false);
                setOnlyPhone(false);
                setMinScore(0);
              }}
            >
              Limpar
            </Button>
            <Button
              className="h-12 flex-1"
              disabled={busy || !categories.length || quota.blocked}
              onClick={() => {
                void startSearch();
              }}
            >
              Aplicar
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {savedSearches.length > 0 ? (
        <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
          {savedSearches.map((s) => (
            <span
              key={s.id}
              className="inline-flex shrink-0 items-center gap-2 rounded-full border border-border px-3 py-2 text-xs text-muted-foreground"
            >
              <button
                type="button"
                className="hover:text-foreground"
                onClick={() => {
                  const savedCountry = s.country ?? "BR";
                  setCountry(savedCountry);
                  setCategories([s.category]);
                  setCity(s.city);
                  setLocationsText((s.locations ?? []).filter((location) => location !== s.city).join("; "));
                  setState(s.state);
                  setQuery(s.term ?? "");
                                void runSearch({
                    category: s.category,
                    city: s.city,
                    state: s.state,
                    ...(s.locations?.length ? { locations: s.locations } : {}),
                    ...(s.term ? { term: s.term } : {}),
                    country: savedCountry,
                  });
                }}
              >
                {s.query} ({s.results})
              </button>
              <button type="button" aria-label="Remover busca" onClick={() => removeSavedSearch(s.id)}>
                ×
              </button>
            </span>
          ))}
        </div>
      ) : null}

      {busy ? (
        <div className="space-y-3">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Buscando empresas…
          </p>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-52 w-full rounded-lg" />
            ))}
          </div>
        </div>
      ) : null}

      {search.status === "error" && search.error ? (
        <EmptyState
          title="Não foi possível realizar a busca"
          description={search.error.message || errorHints[search.error.code] || "Tente novamente."}
          action={
            search.error.code === "auth" ? (
              // Sessão ausente ou expirada: repetir a busca não resolve; é preciso entrar de novo.
              <Button onClick={() => void signOut()}>
                <LogIn className="size-4" aria-hidden />
                Entrar novamente
              </Button>
            ) : search.error.code !== "cursor" && search.criteria ? (
              <Button variant="outline" onClick={() => { if (search.criteria) void runSearch(search.criteria); }}>
                Tentar novamente
              </Button>
            ) : null
          }
        />
      ) : null}

      {search.status === "idle" ? (
        <EmptyState
          title="Comece uma busca"
          description="Escolha uma categoria e uma localidade para pesquisar empresas reais e identificar sites não informados na fonte."
        />
      ) : null}

      {search.status === "success" ? (
        results.length === 0 && loadingMore ? (
          <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden />Continuando a busca…</p>
        ) : results.length === 0 ? (
          <EmptyState
            title={search.outcome?.total === 0 ? "Nenhuma empresa encontrada" : "Não encontramos empresas com esses filtros"}
            description={
              search.outcome?.total === 0
                ? "Nenhuma empresa correspondente foi encontrada nas áreas já consultadas. A busca não representa o estado inteiro enquanto houver áreas pendentes."
                : "A busca retornou empresas, mas os filtros atuais removeram todas. Reduza o score mínimo ou desmarque os filtros."
            }
            action={
              search.outcome?.nextPageToken ? (
                <Button
                  variant="outline"
                  onClick={() => void loadMore()}
                  disabled={busy}
                >
                  {loadingMore ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Search className="size-4" aria-hidden />}
                  Encontrar mais empresas
                </Button>
              ) : (
                <Button variant="outline" onClick={() => setFiltersOpen(true)} className="md:hidden">
                  Ajustar filtros
                </Button>
              )
            }
          />
        ) : (
          <>
            <section className="relative overflow-hidden rounded-xl border border-border/80 bg-card p-4 shadow-sm sm:p-5" aria-label="Resumo da busca">
              <div className="absolute inset-y-0 left-0 w-1 bg-primary" />
              <div className="flex flex-col gap-4 pl-2 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Resultados da busca</p>
                  <p className="mt-1 text-lg font-semibold text-foreground">
                    {results.length} resultados
                    <span className="text-sm font-normal text-muted-foreground">
                      {search.outcome?.areaLabel ? ` em ${search.outcome.areaLabel}` : ""}
                      {search.outcome?.truncated ? " (busca parcial; há áreas pendentes ou uma consulta falhou)" : ""}
                      {search.outcome?.cached ? " · cache" : ""}
                    </span>
                    {selection.length > 0 ? (
                      <span className="ml-2 text-sm font-normal text-primary">· {selectionLabel(selection.length)}</span>
                    ) : null}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {isUS ? "Local da busca" : "Área da busca"}
                    {isUS ? (city.trim() ? <> · Local: <span className="font-medium text-foreground">{[city, state].filter(Boolean).join(" - ")}</span></> : null) : selectedLocations.length ? <> · Locais selecionados: <span className="font-medium text-foreground">{selectedLocations.join(" · ")}</span></> : <> · Estado: <span className="font-medium text-foreground">{BRAZILIAN_STATES[state as keyof typeof BRAZILIAN_STATES].name} ({state})</span></>}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant={allVisibleSelected ? "secondary" : "outline"}
                    onClick={() =>
                      allVisibleSelected ? deselectMany(results.map((b) => b.id)) : selectMany(results)
                    }
                  >
                    <CheckSquare className="size-4" aria-hidden />
                    {allVisibleSelected ? "Desmarcar resultados" : "Selecionar resultados"}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => {
                    const withEmail = results.filter((b) => emailOf(b));
                    if (!withEmail.length) { toast.error("Nenhum resultado tem e-mail preenchido."); return; }
                    selectMany(withEmail);
                    toast.success(`${withEmail.length} com e-mail selecionados.`);
                  }}>
                    <Mail className="size-4" aria-hidden />
                    Selecionar todos com e-mail
                  </Button>
                  <Button size="sm" variant="outline" asChild>
                    <Link to="/rapido">
                      <Zap className="size-4" aria-hidden />
                      Modo rápido
                    </Link>
                  </Button>
                  <Button size="sm" variant="outline" onClick={toggleMap} aria-pressed={!mapMinimized}>
                    <MapIcon className="size-4" aria-hidden />
                    {mapMinimized ? "Expandir mapa" : "Minimizar mapa"}
                  </Button>
                </div>
              </div>
              {search.outcome?.coverage ? (
                <div className="mt-4 border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground">
                  <p>
                    {search.outcome.coverage.queries} consultas · {search.outcome.coverage.requests} páginas ·{" "}
                    {search.outcome.coverage.rawResults} recebidos {searchDemoMode ? "da demonstração" : "do TomTom"} · {search.outcome.coverage.duplicatesRemoved} duplicados na busca ·{" "}
                    {search.outcome.coverage.savedLeadsRemoved ?? 0} já salvos · {search.outcome.coverage.newBusinessesAdded ?? 0} novos nesta etapa · {search.results.length} únicas ·{" "}
                    {search.results.filter((b) => !b.website).length} sem site informado ·{" "}
                    {search.results.filter((b) => !!b.website).length} com site · {results.length} exibidas
                  </p>
                  {search.outcome.coverage.areasSearched?.length ? (
                    <p className="mt-2">Localidades consultadas: <span className="font-medium text-foreground">{search.outcome.coverage.areasSearched.join(" · ")}</span>{search.outcome.coverage.pendingAreas ? ` · ${search.outcome.coverage.pendingAreas} pendente(s)` : ""}</p>
                  ) : null}
                  {search.outcome.coverage.notes.length ? <p className="mt-2">{search.outcome.coverage.notes.join(" ")}</p> : null}
                </div>
              ) : null}
            </section>

            {/* Minimizado, o mapa é descarregado de verdade (nada roda em segundo plano). */}
            {mapMinimized ? null : (
            <div>
              <ClientOnly fallback={<Skeleton className="h-72 w-full rounded-lg" />}>
                <Suspense fallback={<Skeleton className="h-72 w-full rounded-lg" />}>
                  <ResultsMap businesses={results} onSelect={(b: Business) => openLead(b.id)} />
                </Suspense>
              </ClientOnly>
            </div>
            )}

            <div className="grid gap-3 md:grid-cols-2 md:gap-4 xl:grid-cols-3">
              {results.slice(0, limit).map((b) => (
                <LeadCard key={b.id} business={b} onCreateSite={setSiteFor} selectable />
              ))}
            </div>

            <div ref={loadSentinelRef} className="min-h-8 flex flex-wrap justify-center gap-2" aria-live="polite">
              <p className="w-full text-center text-xs text-muted-foreground">
                Mostrando {Math.min(limit, results.length)} de {results.length} recebida(s) nesta pesquisa · continuar rolando não usa outra pesquisa do seu lote.
              </p>
              {loadingMore ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden />Carregando mais resultados…</p> : null}
              {loadMoreError && !loadingMore ? (
                <div role="alert" className="flex w-full flex-col items-center gap-2 text-sm">
                  <p className="text-destructive">{loadMoreError} Os resultados já exibidos continuam aqui.</p>
                  <Button variant="outline" className="h-11" onClick={() => void loadMore()}>Tentar novamente</Button>
                </div>
              ) : null}
              {batchAction === "end" ? <p className="text-sm text-muted-foreground">Você chegou ao fim dos resultados desta pesquisa.</p> : null}
              {batchAction === "reveal" || batchAction === "fetch" ? (
                <Button variant="outline" className="h-12 w-full sm:w-auto" onClick={continueList} disabled={busy && batchAction === "fetch"}>
                  Carregar mais
                </Button>
              ) : null}

            </div>
          </>
        )
      ) : null}

      <SourceNotice country={country} />
      <CreateSiteDialog business={siteFor} onOpenChange={(open) => !open && setSiteFor(null)} />
      <SelectionBar />
    </div>
  );
}

/** Atalhos de local em linha horizontal, deslizáveis com o dedo — só no celular. */
function SwipeChips({ label, options, active, onPick }: { label: string; options: { value: string; label: string }[]; active: string; onPick: (v: string) => void }) {
  if (!options.length) return null;
  return (
    <div className="sm:hidden">
      <p className="sr-only">{label}</p>
      <div
        role="listbox"
        aria-label={label}
        className="-mx-1 flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain px-1 pb-1 [scrollbar-width:none] [touch-action:pan-x] [&::-webkit-scrollbar]:hidden"
      >
        {options.map((o) => {
          const on = o.value === active;
          return (
            <button
              key={o.value}
              type="button"
              role="option"
              aria-selected={on}
              onClick={() => onPick(o.value)}
              className={`h-9 shrink-0 snap-start whitespace-nowrap rounded-full border px-3 text-xs font-medium transition-colors ${on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-muted/40 text-foreground"}`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
