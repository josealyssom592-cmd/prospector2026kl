import type { SearchCriteria } from "@/types";

/** Uses the existing search action unchanged, appending subsequent categories. */
export async function searchSelectedCategories(
  categories: string[],
  location: Omit<SearchCriteria, "category">,
  runSearch: (criteria: SearchCriteria, append?: boolean) => Promise<void>,
  onProgress: (current: number, total: number) => void = () => {},
) {
  const unique = [...new Set(categories.map((term) => term.trim()).filter(Boolean))];
  // Com termo livre o provedor pesquisa o termo (não a categoria): rodar por categoria repetiria a mesma consulta e gastaria N pesquisas.
  const terms = location.term?.trim() ? unique.slice(0, 1) : unique;
  for (const [index, category] of terms.entries()) {
    onProgress(index + 1, terms.length);
    await runSearch({ ...location, category }, index > 0);
  }
}