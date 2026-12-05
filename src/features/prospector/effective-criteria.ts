/**
 * Critério que a TomTom realmente usa: com termo livre o provedor pesquisa o termo e ignora a
 * categoria (ver buildTomTomSearchUrl). Histórico, rótulos e registros usam esta mesma regra.
 */
export function effectiveCategory(criteria: { category: string; term?: string | undefined }): string | null {
  return criteria.term?.trim() ? null : criteria.category.trim() || null;
}

export function effectiveWhat(criteria: { category: string; term?: string | undefined }): string {
  return criteria.term?.trim() || criteria.category.trim();
}

export function searchLabel(criteria: { category: string; term?: string | undefined; city?: string | undefined; state?: string | undefined; locations?: readonly string[] | undefined }): string {
  const where = criteria.locations?.filter(Boolean).join(" · ") || criteria.city || criteria.state;
  return where ? `${effectiveWhat(criteria)} em ${where}` : effectiveWhat(criteria);
}
