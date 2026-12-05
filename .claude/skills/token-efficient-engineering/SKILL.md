---
name: token-efficient-engineering
description: Reduces Claude Code token and context consumption while preserving engineering quality. Use for repository exploration, coding, debugging, research, refactoring, planning, tests, and long sessions.
---

# Token-Efficient Engineering

## Goal
Achieve high correctness and implementation quality with the smallest useful context, fewest redundant tool calls, and concise outputs. Token economy must never justify skipping necessary security checks, tests, or verification.

## 1. Start with a bounded task
- Convert broad requests into one concrete deliverable and acceptance criteria.
- Identify the smallest set of files, modules, or questions needed.
- Avoid rereading the whole repository in every turn.
- Before exploration, inspect the project tree and its package/build metadata once; then follow imports and references only as needed.

## 2. Explore efficiently
- Prefer targeted commands: `rg`, `git status --short`, `git diff --stat`, focused `find`, focused file ranges, and framework-specific scripts.
- Exclude generated/vendor folders (`node_modules`, `.next`, `dist`, `build`, coverage, caches, lockfile internals) from broad searches unless diagnosing them.
- Never dump all files or all package-lock content into context.
- Use summaries of directory structure and relevant symbols instead of bulk file contents.
- Search for the exact function/component/config first; read its callers and tests next.
- Avoid repeating searches when the result is already in the current context. Keep a short findings note in the repository for durable discoveries.

## 3. Keep tool output small
- Use quiet/concise flags when available.
- Pipe large command output through a focused filter or summarize it with a script.
- Do not print `.env`, credentials, tokens, private keys, full customer records, or production dumps.
- For test suites, start with the smallest relevant test and widen only when needed.
- Do not run the same test/build repeatedly when no relevant code changed.

## 4. Parallelize only independent read-only work
- Use subagents for independent audits (e.g., UI inventory vs API flow vs security review), not for multiple agents editing the same files.
- Give each subagent a narrow question, a file scope, and a strict output format.
- Ask subagents to return findings, evidence paths/line numbers, risks, and unresolved questions—not long narratives or copied source.
- Do not spawn agents if setup and coordination cost exceed the likely savings.

## 5. Research external APIs economically
- Prefer current official documentation for Google Places, Meta WhatsApp, the payment gateway, Supabase, and Vercel.
- Search only for the exact unresolved API behavior or policy needed for the task.
- Capture source URL, document date/version, rule, and implementation consequence in a short decision note.
- Avoid broad repeated research. Reuse verified notes but re-check when the feature version, contract, or policy could have changed.
- Do not rely on old blogs when provider policy or API behavior is material.

## 6. Work in small slices
- Implement one vertical slice at a time: schema + server behavior + UI + tests, where practical.
- Prefer focused diffs and avoid unrelated formatting or refactors.
- Before editing, state the intended files and behavior changes.
- After editing, review `git diff --check` and `git diff --stat`; inspect the actual diff for accidental changes.
- Keep generated docs concise and link to detail rather than repeating it in every file.

## 7. Context and session management
Use the Claude Code commands supported by the installed version:
- `/context` to inspect what is consuming context when a session becomes noisy.
- `/usage` to inspect usage where available in the installed version.
- `/compact` at meaningful milestones, providing a precise focus: current objective, decisions, files changed, tests, and next action.
- `/clear` when switching to an unrelated task and no working context needs to be preserved. Before clearing, write essential decisions/findings to the project notes.

Do not compact constantly. Compact after a meaningful stage or when context is becoming large. Do not use `/clear` in the middle of a dependent debugging or implementation sequence.

## 8. Durable memory, not repeated prompts
- Keep stable project requirements in root `CLAUDE.md` and this project's skill.
- Keep detailed architecture choices in short decision records (ADR) or `docs/decisions/`.
- Keep current stage, next step, blockers, and test state in a concise `docs/WORK-STATUS.md` or project-selected equivalent.
- Update durable notes only when a decision or verified finding changes.
- Do not paste the entire product brief into every turn; refer to the relevant files.

## 9. Output format
For routine implementation, report only:
1. What changed.
2. Important files.
3. Tests/checks run and actual results.
4. Known risks or follow-up.

For audits, provide a concise executive summary, evidence-based findings, severity, and next decisions. Avoid generic explanations and repeated restatements of the prompt.

## 10. Quality guardrail
Never trade correctness for brevity. Do not skip: permission checks, tenant isolation, webhook verification, idempotency, provider policy checks, migration safety, backups, tests, or user approval for sensitive operations.
