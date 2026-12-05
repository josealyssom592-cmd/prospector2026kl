---
name: codebase-audit
description: Performs a read-only, evidence-based audit of an existing web application before refactoring, migration, or SaaS conversion. Use when onboarding to an unfamiliar repository or assessing a downloaded Lovable project.
---

# Read-Only Codebase Audit

## Non-negotiable boundary
The initial audit is read-only. Do not edit, rename, delete, install, migrate, deploy, reset, seed, or run destructive commands. Do not access production data. Do not print secrets. If a command might change state, ask first.

## Audit sequence

### A. Establish repository identity
- Confirm the working directory and repository root.
- Inspect `git status --short`, branch, recent commits if available, and whether the working tree contains uncommitted work.
- Inspect top-level folders, package manifest, lockfile type, framework configuration, scripts, and project docs.
- Identify whether this is the original Lovable export, a later copy, or a modified repository based only on evidence.

### B. Map application structure
Inventory:
- Frontend framework and build tool.
- Routes/pages and navigation.
- Reusable UI components and design system.
- State management and data-fetching approach.
- Backend/API routes/server functions/edge functions.
- Database provider, schema/migrations, and data access layer.
- Authentication and authorization.
- External APIs and SDKs.
- PWA/service worker/mobile behavior.
- Tests, lint, type checking, formatting, build, and CI.

### C. Trace important user workflows
Locate implementation and evidence for:
1. Business search by category/free-text.
2. Location/radius/state/city controls.
3. Google Maps/Places request construction.
4. Search pagination and “load more”.
5. Dedupe and result filtering.
6. Website-presence classification.
7. Opportunities/scoring.
8. Save lead and private portfolio behavior.
9. CRM stages, notes, contact history, follow-up.
10. Dashboard metrics.
11. Freelancer finance module.
12. PWA installation and responsive behavior.

For each, record page/component, service/function, data source, persistence mechanism, current behavior, tests, and limitations. Cite file paths and line ranges where possible.

### D. Investigate Google Places result repetition
Do not guess the cause. Trace the full request path from UI to server/provider and back. Inspect:
- Places API product/version and endpoint/method.
- Search parameters, text query, types, language, region, location bias/restriction, radius, and field mask.
- Pagination token handling, readiness delay, next-page requests, and state reset.
- Whether the application reuses stale tokens or cached responses.
- Deduplication keys and whether they discard new businesses incorrectly.
- Client state merging, offsets, cursor handling, and repeated-request protection.
- Backend and Google API quota/billing/error handling.
- Any fixed result limits or client-side slicing.
- Whether different queries actually reach the provider or only filter the same cached result set.

Classify each finding as confirmed, probable, or unverified. Use current official Google documentation for provider behavior and policy. Do not promise complete coverage.

### E. Security review
Read-only inspection of:
- Secrets accidentally committed or exposed to client bundles (report names/locations only; never print values).
- API key restrictions and server/client boundaries.
- Authentication/session implementation.
- Authorization checks and tenant isolation.
- Database policies (RLS if applicable).
- Direct client writes and trust of client-supplied user IDs or quota values.
- Webhook signature verification and idempotency.
- Input validation, rate limiting, abuse controls, logs, and error leakage.
- CORS, CSP, security headers, dependency risk, and PWA cache exposure.
- Sensitive personal/business data retention and deletion.

Never test exploits against production or attempt unauthorized access.

### F. Data and provider policy audit
- Identify which fields originate from Google Places vs user entry vs other providers.
- Verify current official storage, caching, attribution, display, and Place ID requirements.
- Flag any design that assumes indefinite storage of provider data without policy support.
- Identify which current lead records are held in local storage/browser, database, or another system.
- Do not copy production data into reports.

### G. Operational review
- Build/test scripts (inspect first; run only if safe and approved for read-only validation).
- Environment variable names (never values).
- Hosting/deployment configuration.
- Logging and monitoring.
- Backup/migration approach.
- Dependency versions and obvious unsupported packages.

## Required deliverables
Produce a concise audit with these sections:
1. Executive summary (what exists and overall condition, without unsupported score).
2. Stack map.
3. Feature inventory table: feature, file evidence, current persistence, status.
4. PRESERVE / FIX / EVOLVE matrix.
5. Google Places investigation: confirmed root causes, hypotheses, evidence, official docs still needed.
6. Security and privacy risks ranked Critical / High / Medium / Low, with evidence.
7. Architecture and provider constraints.
8. Migration risks and rollback considerations.
9. Recommended phased roadmap with dependencies.
10. Up to five unresolved questions, only where owner input is necessary.

Do not make code changes as part of the audit. End by explicitly asking for approval before implementation.
