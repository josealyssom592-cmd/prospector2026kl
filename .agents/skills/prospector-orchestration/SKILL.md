---
name: prospector-orchestration
description: Use whenever planning, researching, implementing, debugging, reviewing, or resuming work in the Prospector SaaS repository.
---

# Prospector Operating Skill

## Required context
Before a task, inspect only what is relevant and read:
- AGENTS.md and CLAUDE.md
- docs/WORK-STATUS.md
- The applicable skill in .claude/skills/
- The exact files and tests involved

Use this precedence for conflicting facts: newest owner instruction, latest verified WORK-STATUS, CLAUDE.md, project skills, then older historical notes. Record unresolved conflicts instead of guessing.

## Confirmed product constraints
- Existing repository is the source of truth. Preserve working features; no rewrite.
- First release is Brazil only.
- TomTom is the selected business-search provider. Do not add Google Places or Mapbox or replace TomTom without explicit approval.
- Keep TomTom integration incremental. Current search uses Search API v2; investigate current official docs before proposing any API migration.
- Preserve pagination, server-side quota controls, signed cursors, per-user privacy, and deduplication.
- New search execution consumes quota; loading more pages of the same search must not.
- WhatsApp v1 uses a wa.me link. No WhatsApp Web automation, unofficial bulk send, or unsolicited outreach automation.
- No CSV import/export or automatic website-quality analysis.
- Do not invent business data, reviews, phone numbers, metrics, plan prices, quotas, or provider capabilities.

## Security and change control
- Never open, print, copy, or search the contents of .env, auth files, tokens, API keys, or production dumps.
- Secrets remain server-side. Do not place credentials in browser bundles, prompts, commits, reports, or screenshots.
- No push, deploy, remote migration, production data change, payment, key rotation, new paid API, or external messaging without explicit owner approval.
- Inspect git status before changing anything. Preserve existing user changes and local commits.
- Do not reset, clean, stash, amend, rebase, or overwrite existing work.
- One agent may write code at a time. Reviewers and researchers are read-only.
- Ask before destructive or irreversible actions. Instructions are not a substitute for operating-system permissions.

## Engineering workflow
Use Superpowers selectively: brainstorming when requirements are unclear; writing-plans before substantial work; TDD for code; systematic-debugging for defects; verification-before-completion before reporting; requesting-code-review for important changes. Use git worktrees for implementation only after confirming the current working tree can be preserved safely.
Load project skills progressively: prospector-saas, codebase-audit, token-efficient-engineering, premium-saas-design. Do not load all of them for unrelated work.
Deliver small vertical slices, focused diffs, targeted tests, and evidence-based reports. Never claim a test ran unless its output was checked.

## Research
For market and product research, use official documentation first, then product sites, Reddit/community discussions, review platforms, and public social content. TikTok Creative Center can inform trends and creative patterns. Instagram, TikTok, YouTube, and other networks are research sources, not permission to scrape profiles, harvest personal data, or automate DMs. Distinguish published date from event date and cite every external factual claim.
Use the principle: qualidade máxima, velocidade e economia extrema de tokens.