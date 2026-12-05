# Prospector SaaS — Project Instructions

## Product direction
Evolve the existing Lovable-downloaded Prospector into a secure, paid micro-SaaS for Brazilian freelancers who sell websites. The downloaded repository is the source of truth. Preserve existing valuable functionality; do not rebuild from scratch or remove features without evidence and explicit approval.

## Working rules
- Begin with read-only repository inspection. Do not edit, migrate, delete, install, deploy, or run destructive commands until the owner approves a written audit and implementation plan.
- Separate confirmed requirements, observed code facts, hypotheses, and decisions still requiring approval. Never present an assumption as a fact.
- Work in small, reviewable stages. Before each change, state its scope, files likely affected, risks, and verification plan.
- Keep the current app working. Use the smallest safe change that achieves the requirement. Reuse existing components and business logic where sound.
- Do not expose secrets. Never print, commit, or copy API keys, tokens, passwords, OAuth secrets, or production environment values. Do not request secrets in chat.
- Verify current provider documentation and terms before implementing Google Places, WhatsApp/Meta, payment, authentication, or hosting integrations.
- The repository already contains an `AGENTS.md` generated/maintained during prior Lovable work. Read it during the audit, but treat it as historical project guidance. Where it conflicts with the owner's newer explicit decisions in this `CLAUDE.md` and the initial prompt, the newer owner-approved decisions take precedence. Record conflicts; do not silently follow outdated instructions or rewrite `AGENTS.md` during the read-only audit.
- The owner reports that the current search uses Google Maps/Places, but the repository inventory includes a TomTom SDK dependency and a `tomtom-search.functions.ts` implementation. This is a required discrepancy to investigate: trace the real active runtime path before stating which provider is currently used. Do not switch, remove, or add providers without approval.
- A `.env` file exists in the repository and is already tracked by Git. An ignore rule has now been added to `.gitignore`, but that does not untrack an existing file. Never access it through Read, Bash, PowerShell, scripts, or any other route; never print, copy, or expose its contents. Report this as a high-priority secret-management risk without changing Git history/index, rotating keys, or editing credentials during the audit. Do not run a remote/cloud session or sync/push this repository until the owner approves a safe remediation plan.
- Prospecting destinations (owner decision, 2026-12-04, permanent): the TomTom business search allows ONLY these 7 countries: Brazil (default), Portugal, Ireland, France, Italy, Mexico, Spain. The UI, billing and customer operations stay in Brazilian Portuguese for Brazilian users. Do not add other countries or a worldwide list without explicit owner approval. Source of truth: `SEARCH_COUNTRIES` in `src/data/countries.ts`.

## Skills
Project-specific skills in `.claude/skills/` (available to the Claude Desktop Code session opened on this project):
- `prospector-saas` — product requirements, architecture, quotas, subscriptions, CRM, privacy, APIs, and implementation decisions.
- `codebase-audit` — read-only repository discovery and evidence-based technical audits.
- `token-efficient-engineering` — token/context economy without skipping engineering verification.
- `premium-saas-design` — distinctive product UI/UX, design system, accessibility, responsive behavior, and critique.

Relevant user-level skills are already installed in `%USERPROFILE%\.claude\skills` and are shared by Claude Code CLI and Claude Desktop Code. Use them only when relevant; do not copy or duplicate them into this project:
- `implicit-token-savings` — choose narrow commands and concise tool output.
- `context-compression` — durable, structured handoff summaries that preserve files, decisions, risks, and next steps.
- `context-budget` — use native `/context` and `/usage` commands; never scan files to estimate live context.
- `frontend-design` — create a distinctive visual identity rather than generic SaaS UI.
- `web-design-guidelines` — review UI accessibility, interaction, and interface guideline compliance.
- `vercel-react-best-practices` — React performance and rendering patterns; apply relevant rules even though this repository uses TanStack Start rather than Next.js.
- `outbound-prospecting` — use later for ethical lead qualification, outreach flows, and pipeline practices; do not apply it to the initial code audit.

The user's global Claude Code settings already enable `espaco-em-codigo`, `context-mode`, and `claude-mem`. Do not reinstall or duplicate them. Use only if the Claude Desktop Code session exposes them and they add concrete value.

Load skills progressively and selectively. Do not load all skills into every task or repeat their contents in prompts.

## Critical product rules
- Preserve the existing Prospector's useful search, filters, categories, location controls, opportunities, leads, follow-ups, dashboard, finance, and PWA capabilities after validating them in the code.
- A new search execution consumes one quota unit. The same category searched in another city is another execution. Repeating the same search is also another execution.
- Loading more pages/results for the same search is continuation and must not consume another quota unit.
- The daily quota does not reset at midnight. Once the user exhausts the quota, the reset occurs 24 hours after the exhaustion timestamp (same clock time next day).
- Users have private lead portfolios. A user must not see another user's saved leads, notes, history, conversations, or financial records.
- A duplicate business should be blocked from being saved twice in the same user's portfolio (validate identity-matching strategy before implementation).
- Opening WhatsApp from a search result must be possible without saving the lead. “Save lead” remains a separate optional action.
- CRM must support both Kanban and table views. Pipeline stages: Novo lead, Contato realizado, Respondeu, Interessado, Em negociação, Cliente fechado, Sem interesse.
- Do not add CSV import or export.
- AI-generated commercial messages are Professional-plan functionality only.
- Follow-up notifications are required inside the app, in the browser, and by email.
- WhatsApp must use an official, policy-compliant Meta integration. Do not automate WhatsApp Web or use unofficial bulk-sending methods.

## Stack preference
The owner has expressed a preference for Claude Code + Supabase + Vercel. Treat that as the target direction, not permission to migrate blindly. First inspect the repository and report the current stack. Recommend the smallest safe path and validate compatibility, cost, security, and provider policies before changing infrastructure.

## Initial-session behavior
When first opening this repository, read this file and the relevant project skills, then perform a read-only audit. Do not start implementation. Deliver a concise inventory, PRESERVE / FIX / EVOLVE assessment, high-risk findings, unknowns, and a phased plan. Ask no more than five unresolved questions in one batch, and do not repeat already answered questions.
