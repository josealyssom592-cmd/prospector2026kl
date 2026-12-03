import type { SearchCriteria, SearchOutcome } from "@/types";
export function searchIdentity(c: SearchCriteria) { return JSON.stringify([c.country??"BR",c.category,c.state,c.city,c.locations??[],c.term??""]); }
export function nextCriteria(c: SearchCriteria, outcome: SearchOutcome): SearchCriteria | null {
  if(outcome.nextPageToken) return {...c,pageToken:outcome.nextPageToken};
  if(outcome.coverage?.hasMoreAreas) { const { pageToken: _token, ...base }=c; return {...base,discoveryOffset:(c.discoveryOffset??0)+3}; }
  return null;
}
export function updateContinuations(queue: SearchCriteria[], c: SearchCriteria, outcome: SearchOutcome) {
  const remaining=queue.filter(item=>searchIdentity(item)!==searchIdentity(c));
  const next=nextCriteria(c,outcome);
  return next?[...remaining,next]:remaining;
}
/** Máximo de páginas buscadas automaticamente após uma página sem empresas novas. */
export const MAX_AUTO_FILL_PAGES = 2;
/** Decide se a busca deve buscar a próxima página sozinha (página sem novidades, com teto). */
export function shouldAutoContinue(freshCount: number, nextPageToken: string | null | undefined, fill: number) {
  return freshCount === 0 && !!nextPageToken && fill < MAX_AUTO_FILL_PAGES;
}
