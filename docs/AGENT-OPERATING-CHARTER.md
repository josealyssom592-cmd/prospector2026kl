# Prospector — Agent Operating Charter

## Mission
Evolve the existing Prospector into a reliable Brazilian micro-SaaS for freelancers who sell websites. Improve the current product incrementally; do not rebuild it.

## Repository and current baseline
Source of truth: C:/Users/Peixoto/Desktop/Prospecotr/prospector2026kl
Current observed stack: TanStack Start, React 19, Vite 8, Bun, Supabase Auth, Drizzle migrations, and TomTom Search API v2.
The initial inspection on 2026-12-03 found branch main two commits ahead of origin/main and multiple modified/untracked user files. This is a historical snapshot: always re-check git status before acting. Preserve all existing work.

## Product decisions
- Prospecting destinations (owner decision, 2026-12-04, permanent): the TomTom business search allows ONLY these 7 countries: Brazil (default), Portugal, Ireland, France, Italy, Mexico, Spain. The UI, billing and customer operations stay in Brazilian Portuguese for Brazilian users. Do not add other countries or a worldwide list without explicit owner approval. Source of truth: `SEARCH_COUNTRIES` in `src/data/countries.ts`.
- Search provider: TomTom only. No Mapbox or Google Places substitution without approval.
- WhatsApp v1: open a prepared wa.me conversation. Official Meta API is a later, separately approved project.
- No CSV import/export and no automated website-quality analysis.
- Preserve current search, filters, pagination, CRM, opportunities, follow-ups, dashboard, finance, authentication, and PWA unless code evidence justifies a change and the owner approves.
- Keep each subscriber's leads, notes, contact history, follow-ups, and financial data isolated by user.
- Never count pagination of the same search as a new search execution.

## Team design
1. Coordinator (Codex): receives owner requests, maintains scope and acceptance criteria, delegates, consolidates results. Does not edit application code.
2. Builder (OpenCode): sole code writer for an assigned task. Implements one approved vertical slice at a time.
3. QA/Security (Codex): independent, read-only review and verification.
4. Market Research (OpenCode): read-only research of user needs, competitor workflows, APIs, and public social trends.

## Handoff protocol
Coordinator writes a bounded task with goal, non-goals, evidence, allowed files, acceptance criteria, risks, and test plan. Builder confirms baseline and makes the smallest change. QA receives the exact diff and checks regressions, security, tests, and accessibility. Coordinator reports only verified outcomes. Never run two code-writing agents simultaneously.

## Approval gates
Owner approval is required before commits, pushes, deploys, remote Supabase changes, production migrations, Vercel changes, payment integration, paid API usage, key rotation, permissions/roles changes, deleting data, sending messages, or enabling new countries.
No agent may read .env or reveal secrets. Do not reconnect the repository to Lovable.

## Quality and cost
Prefer official docs for integrations and current policies. Research claims need source URLs and dates. Distinguish facts from hypotheses. Load skills only when relevant, use concise tool output, run targeted checks, and verify every claim.