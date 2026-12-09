# Agent rules

Short rules for AI agents working in this repo.

## Source of truth

- Plan & architecture: [`ARCHITECTURE.md`](ARCHITECTURE.md), [`PLAN.md`](PLAN.md)
- Retired-system audit, not the build: [`AUDIT.md`](AUDIT.md)
- Work status & tasks: [`TASK.md`](TASK.md) — keep status in sync when you finish or change scope

## Git

- **Remote:** `https://github.com/pixelette-technologies/hr-ai-agent.git` (`origin`)
- **Integration branch:** `develop` — day-to-day work and pushes land here
- `main`**:** protected default on GitHub; do **not** push feature/WIP work there. Promote `develop` → `main` only when the human asks
- Never commit or push unless the human asks first
- Commit messages: one short, human line. No tool/agent branding (e.g. no “Made with Cursor”)

### Do not commit (see `.gitignore`)

- Secrets / env: `.env`, `.env.local`, and other `.env*` (examples like `.env*.example` are OK)
- Cursor / IDE: `.cursor/`, `.vscode/`, `.idea/`
- Local vault notes: `/docs` (session logs, runbooks — stay on disk only)
- Build / deps: `node_modules/`, `.next/`, coverage, Playwright reports, `.vercel/`

## Pre-push review gate

Never push until the human asks. After a successful commit (or if work is already committed), **before** `git push`, always run **one** subagent review of the commits about to be pushed. Skip only if the human explicitly says to skip review.

**Give the subagent:**

- Diff vs upstream/base: `git log` + `git diff` for the range about to be pushed
- Plan docs: [`PLAN.md`](PLAN.md), [`ARCHITECTURE.md`](ARCHITECTURE.md), [`TASK.md`](TASK.md)

**Review bar:** normal senior review — real issues only, not nitpicks or linter-covered style.

**Checklist the subagent must cover:**

1. **Scope** — matches intended work in the docs; no silent scope creep
2. **Security** — authz, secrets, injection, data exposure, unsafe defaults — plausible risks only
3. **Code quality** — clarity, reuse, no overengineering; obvious bugs / fragile patterns
4. **Tests** — per TASK/PLAN for this stage: required tests present and covering the right acceptance; if not required yet, say so

**Subagent output** (≤ ~500 words):

- Short bullets under those four headings
- Final line exactly `VERDICT: APPROVE` or `VERDICT: NEED CHANGES`
- On `NEED CHANGES`, list concrete fixes

**Main agent after the verdict:**

- `APPROVE` → run fresh build, typecheck, and lint (required before push), then push
- `NEED CHANGES` → do **not** push; summarize blockers for the human (also ≤ ~500 words) and wait

## Workflow

Always: **Research → Plan → Implement → Verify**.

If anything fails (especially at verify), go back to Research and run the loop again. Do not mark work done until verify passes, or a human explicitly says to mark it done.

Before any push: Pre-push review gate (above), then fresh build, typecheck, and lint. After a phase: check that tests are green.

## Code

- Act as a senior engineer: clear design, DRY, no overengineering.
- Prefer reuse — check for an existing feature / function / hook before adding a new one.
- Comments only when needed; keep them short and human. No AI flair or decorative markers.