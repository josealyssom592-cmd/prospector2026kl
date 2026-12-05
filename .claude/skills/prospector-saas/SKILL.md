---
name: prospector-saas
description: Product and engineering guidance for evolving the existing Prospector into a secure Brazilian micro-SaaS. Use for requirements, architecture, quotas, subscriptions, CRM, lead search, Google Places, WhatsApp, Supabase, Vercel, admin, and implementation planning.
---

# Prospector SaaS — Product and Engineering Skill

## 1. Mission
Evolve the owner's existing Lovable-downloaded Prospector into a commercially operated micro-SaaS for freelancers who sell websites. The existing codebase and its working functionality are the starting point. Do not create a replacement product from scratch.

The first commercial release is Brazil-only for business research, subscriptions, billing, and customer operations. The United States, Portugal, Spain, the United Kingdom, Germany, France, and Italy are future expansion markets only. Design the architecture so expansion is possible without enabling those markets in the first release. Any activation of international research, billing, or localization requires the owner's explicit approval.

## 2. Product principles
1. Preserve before replacing. Inspect the implementation and demonstrate why a change is needed.
2. Make the product useful for daily sales work, not just for finding business listings.
3. Keep each subscriber's business data private and isolated.
4. Treat provider restrictions, billing rules, privacy, and security as architecture requirements.
5. Prefer simple, maintainable functionality over unnecessary abstractions.
6. Never invent product requirements, business facts, API capabilities, prices, plan quotas, or provider behavior.
7. Ask the owner for approval where a decision affects cost, customer experience, external commitments, privacy, or irreversible migrations.

## 3. Confirmed product and commercial requirements

### Audience and positioning
- Paid micro-SaaS for freelancers who sell websites.
- Prospecting destinations (owner decision, 2026-12-04, permanent): the TomTom business search allows ONLY these 7 countries: Brazil (default), Portugal, Ireland, France, Italy, Mexico, Spain. The UI, billing and customer operations stay in Brazilian Portuguese for Brazilian users. Do not add other countries or a worldwide list without explicit owner approval. Source of truth: `SEARCH_COUNTRIES` in `src/data/countries.ts`.
- Visual identity must be distinctive, premium, professional, and non-generic.
- Reference products are inspiration only; never copy their branding, layout, text, or proprietary UI.

### Existing product as baseline
The owner says the current Prospector's functionality is good and wants to preserve it while improving design, reliability, security, and adding capabilities. Audit the actual repository to confirm each feature before making claims.

Known areas to inspect and preserve where working:
- Business search by category and free-text term.
- Location selection (country/state/city/region/radius, according to existing implementation).
- Search filters, including “sem site”, phone, and score where present.
- Google Maps/Places results and map display.
- Opportunities/lead prioritization.
- Saved leads.
- Follow-ups.
- Dashboard and freelancer finance features.
- PWA/mobile experience.

### Plans and subscriptions
- Two tiers: Básico and Profissional.
- Each tier has weekly and monthly subscription options.
- Exact prices, quota values, feature matrix, proration, grace period, cancellation, retries, and dunning behavior are not yet approved. Recommend a model based on provider/API cost and obtain approval before implementation.
- The owner wants to accept only payment methods offered by their stated payment provider, referred to by the owner as “ASA”. Inspect the repository and confirm the exact provider identity before integration; do not silently assume its name or capabilities.
- Do not hardcode prices or payment methods based on assumptions.

### Authentication and accounts
- Registration/login by email and password.
- Google sign-in.
- Email verification is mandatory.
- Users' saved leads, notes, history, follow-ups, conversations, and freelancer financial data must be private to their own account.
- The owner needs a complete administrative panel, separate from subscriber accounts. Admin capabilities should be designed after audit: users, subscriptions, plans, quotas, billing events, API usage/costs, errors, activity, support, and settings. Enforce authorization server-side; hiding UI is not security.

### Search quota — exact business rule
Count search executions, not companies returned, result pages, or unique categories.
- Every new executed search consumes one unit.
- The same category searched in a different city consumes another unit.
- Repeating the same category/search again consumes another unit.
- Changing to another category consumes another unit.
- “Load more” / pagination / continuation of the exact same search must not consume another unit.
- Example: barbearias—São Paulo = 1; barbearias—Londrina = 2; restaurants—Ibiporã = 3.
- Once a subscriber reaches their daily quota, block new search executions until 24 hours after the moment the quota was exhausted. Example: quota exhausted at 16:30; reset at 16:30 the following day. This is not a midnight reset.
- Implement this using server-authoritative timestamps and atomic quota updates to prevent concurrent requests bypassing the limit. Store the search/session identifier needed to distinguish a new search from pagination.
- Exact quota values per plan remain unapproved; do not invent them.
- Define and test edge cases: simultaneous tabs, retries, time-zone handling, daylight-saving changes, failed API requests, abandoned searches, and plan changes. Present a proposal before locking behavior for ambiguous cases.

### Lead detection and search
- Search all business types, not only businesses without a website.
- Keep a filter that lets the user choose “somente sem site” or “todas”.
- A business whose URL is only Instagram, WhatsApp, Linktree, Beacons, or another social/profile/link-in-bio page should be classified as “sem site próprio”.
- Do not perform automatic quality scoring/auditing of business websites. The owner explicitly rejected that feature.
- Existing Google Maps/Places API is the current provider. The owner reports that results repeat and the search often cannot load newer/different businesses. Diagnose the implementation before recommending a provider switch.
- Investigate API method/version, pagination tokens, token readiness, query strategy, radius/coverage, location bias/restriction, caching, deduplication, quotas/billing, result ranking, and provider coverage using current official documentation.
- Never promise exhaustive coverage: explain the limits of the selected provider and design useful search variations/coverage expansion within provider rules.
- If evaluating alternative data providers, compare coverage in Brazil, freshness, permitted persistent storage, pricing, rate limits, attribution, reliability, and integration effort. Do not switch providers without owner approval.

### Leads and CRM
- The user may open WhatsApp from a search result without saving the business.
- “Salvar lead” is a separate, optional action.
- Each user has a private lead portfolio.
- Block saving the same business twice in one user's portfolio. Define a robust matching strategy from available identifiers (provider Place ID, normalized phone, domain, address/name) and report false-positive risks before implementation. Do not merge different branches just because names match.
- CRM must have Kanban and table views with a toggle between them.
- Confirmed pipeline stages, in this order:
  1. Novo lead
  2. Contato realizado
  3. Respondeu
  4. Interessado
  5. Em negociação
  6. Cliente fechado
  7. Sem interesse
- Each lead should support a detailed record: user notes, contact history, last-contact date, next follow-up date, negotiation notes, and outcome. This is approved in principle; inspect existing behavior and avoid duplicating overlapping records.
- Maintain and substantially improve the Opportunities area. Existing known filters include no website, phone, WhatsApp availability, ratings, and score/priority where the provider data supports them.
- Do not implement CSV import or export.

### Dashboard
The subscriber dashboard must include:
- Searches used and remaining.
- Businesses found.
- Saved leads.
- Contacts made.
- Interested prospects.
- Closed customers.
- Revenue from the freelancer's website sales.
- Outstanding amounts owed to the freelancer.
- Upcoming follow-ups.
- Performance chart.

Keep subscriber business revenue separate from the SaaS subscription revenue visible to the platform administrator.

### Freelancer finance module
- Preserve and significantly improve the existing finance functionality.
- The finance module tracks the freelancer's own website sales, not the Prospector subscription revenue.
- Inspect current implementation first. Potential items to evaluate: client, project value, amount received, amount outstanding, due dates, expenses, profit, recurring maintenance revenue, monthly targets, and payment history.
- The owner has not yet approved every detailed finance field. Present a concise feature proposal before expanding the module.

### Follow-ups and notifications
- Follow-up reminders in all three channels: inside the app, browser notifications, and email.
- Respect browser permission controls and provide settings to enable/disable channels.
- Avoid duplicate notifications and define timezone/reminder delivery behavior.

### WhatsApp
- Use the official Meta WhatsApp Business Platform/API only. Do not automate WhatsApp Web, browser sessions, unofficial libraries, or prohibited bulk messaging.
- Desired direction: conversations/replies should be visible inside Prospector and the freelancer should be able to respond from within the app.
- User wants to use WhatsApp both through a prepared conversation/open-chat path and an official integration path. Design and document the distinction.
- Evaluate onboarding requirements: each subscriber's business number/WABA connection, permissions, templates, opt-in/consent evidence, webhook verification, delivery statuses, 24-hour customer-service window, template categories, rate/pricing model, number ownership, multi-tenant token handling, and disconnection/revocation.
- Do not assume one shared platform number is appropriate for all freelancers. Present viable account-ownership models and costs for approval.
- The owner wants the system to allow recording why a lead did not respond / the outcome of contact. Treat this as user-entered CRM data, not an AI-inferred fact.
- AI-generated sales messages are Professional-plan functionality only.

### References and visual direction
Use these as sources of inspiration and feature research, not templates to copy:
- Existing Prospector: https://prospector2026kl.lovable.app/
- Prospecta: https://prospecta.business/
- Code Makers: https://www.codemakers.com.br/

Reference use:
- Extract useful workflows, feature patterns, navigation concepts, and interaction ideas.
- Do not copy code, branding, layout, copywriting, trade dress, or proprietary visual design.
- Create a distinct design system with a recognizable visual language, thoughtful typography, spacing, hierarchy, responsive behavior, accessible contrast, and polished states.
- Do not choose dark or light mode until the repository and visual references have been reviewed. Recommend an original direction and ask for approval when the choice is material.

## 4. Preferred technical direction — not a blind migration
Owner preference: Claude Code for development, Supabase for backend/database/auth, Vercel for deployment. Audit first.
- Inspect current framework, database, auth, edge/server functions, hosting, environment variables, and integrations.
- Report what can be kept and the migration cost/risk.
- Prefer an incremental migration over a rewrite when reasonable.
- Define tenant isolation and authorization at the database and server layers (e.g., RLS if Supabase is selected).
- Secrets stay server-side. Never put service-role keys, provider secrets, or payment secrets in browser code.
- Use migrations and backups; never modify production data without explicit approval and a rollback plan.

## 5. Compliance and data governance
Before designing permanent lead storage, verify current provider terms and official documentation.
- For Google Maps/Places, check current storage, caching, attribution, display, and Place ID rules. Do not assume every returned field may be stored indefinitely.
- Separate provider-derived fields from user-authored notes, contact outcomes, and business data supplied directly by the user.
- If the required private CRM persistence conflicts with provider restrictions, present compliant options (e.g., store permitted identifiers, refresh data, obtain separately licensed business data) and their trade-offs. Do not silently violate provider terms.
- Apply data minimization, access controls, secure secrets, audit logs for sensitive admin actions, backup/restore, retention/deletion policy, and LGPD considerations.
- For WhatsApp, verify current Meta requirements and consent rules before any messaging workflow.
- For payments, verify current provider API, webhook signature verification, idempotency, subscription states, and supported payment methods.

## 6. Required delivery workflow
For every significant task:
1. Understand the request and identify the smallest relevant code area.
2. Inspect only relevant files and existing patterns.
3. State assumptions and unresolved decisions.
4. Provide a short implementation plan, files likely affected, and test plan.
5. Wait for approval when the task changes architecture, external integrations, billing, data model, security policy, or user-visible behavior not already approved.
6. Implement in small increments.
7. Run targeted tests, type checks, lint, and build where available.
8. Report what changed, tests run, remaining risks, and how to verify manually.

Never claim a command/test succeeded unless it was actually run and its result checked.
