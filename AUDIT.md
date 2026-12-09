# Board audit of the retired HR dashboard

This file is the 13 July 2026 assessment of the old Next.js app and the session-based agent around it. That app is retired. Its schema is not in this repo.

The living design is [ARCHITECTURE.md](ARCHITECTURE.md). The build sequence is [PLAN.md](PLAN.md).

---

# Board Audit — Pixelette AI-Native HR Operating System
### Final Enterprise-Architecture Assessment · 2026-07-13

---

## 1. Executive Summary

This system markets internally as an "AI-native HR Operating System." After a full four-layer reconnaissance (data/backend, API/security, frontend/modules, AI/agentic) and five independent audits, the honest architectural truth is narrower and, in most respects, more defensible than the branding: **it is a solid, conventional Next.js 15 / Prisma 6 / Postgres HR dashboard, wrapped by an informal single-Claude-session operations layer.** It is *not* an engineered multi-agent enterprise AI platform, and — to its credit — the codebase never pretends to be one.

**The five most important truths, ranked:**

1. **There is no AI in the application, and no engineered agent framework anywhere.** The Next.js app contains zero LLM code (`package.json`: no `openai`/`@anthropic-ai/*`/`langchain`). The only in-app "AI" is a deterministic, explainable heuristic scorer (`src/lib/screening.ts`, `SCORER_VERSION="HEURISTIC_V1"`, `isAiGenerated=false`). The "agentic system" is **one Claude chat/CLI session role-switching between six markdown skill prompts** — no orchestrator, no planner, no multi-agent framework (CrewAI/AutoGen/LangGraph all verified absent). This was an explicit, documented design choice, not an omission (`hr-agentic-skills.md:10`, `ai-hr-roadmap.md:17,72`: *"No orchestrator agent — that was explicitly rejected."*).

2. **The operational runtime is ephemeral and has a bus factor of one.** Every "watcher" (13:10 attendance audit, hourly inbox sweep, CEO-DM watch, renewals) is a session-scoped cron re-armed *by hand each day*; it dies silently when the session drops (`hr-meeting-watch/SKILL.md:25`, `continuity.md:21`: *"crons die with session"*). One human (Ammar) is orchestrator, worker, and monitor simultaneously. There is no durable scheduler, no failover, no dead-man's-switch.

3. **The transactional core is genuinely above-average for its scale — but not production-deployable as-is.** Real strengths: query-layer RBAC with closed IDOR (`employees.ts:97-98`), field-level AES-256-GCM PII encryption (`crypto.ts:41-48`), correct transactional consistency with atomic `{increment}` (`leave/actions.ts:128-143`), and a broadly-exercised append-only audit log including DECRYPT events (32 call sites). But **there is no committed migration history** (`db push` only, no `prisma/migrations/`), **no backups**, and **zero automated tests** over payroll math, PII crypto, and RBAC.

4. **The system's compliance posture is bimodal: exemplary on GDPR Art. 22, weak-to-absent on nearly everything else operational.** The explainable-scorer-with-human-decision seam is best-in-class for automated-decision governance. But observability scores ~1/10 — with no metrics, tracing, or alerting, **the GDPR Art. 33 72-hour breach-notification duty is effectively impossible to satisfy**, and data-residency (PK ↔ UK, no adequacy decision), erasure/retention, and SOC 2 readiness are all unmet.

5. **The safety-critical controls are prose, not code.** "Advisory-only," "draft-only," "flag-only," "no-PII-in-vault," and human-in-the-loop are consistently written into skill files but nowhere *enforced*. The system's own logs record a **"sixth wrongful 'absent' flag"** where exonerating evidence was on disk but never consulted (`hr-meeting-watch/SKILL.md:14-18`). Attendance feeds payroll; a soft control that has already failed six times is carrying a hard responsibility.

**Verdict in one line:** an honest, tight, above-average *internal HR tool* with a deliberately thin connector-first agent boundary — materially incomplete as an HRIS, untested everywhere it matters, and not production-safe for enterprise until migrations, backups, tests, and observability exist.

---

## 2. Overall Architecture

The system is a **two-plane design** meeting at exactly one seam — a Postgres work-table. Plane A (the Next.js monolith) is the sole transactional system of record and deliberately holds **no** Drive/DocuSign/Slack credentials. Plane B (a single external Claude session) performs all side-effectful I/O via MCP connectors and browser automation. This "connector-first" split — keeping secrets and blast radius out of the web tier — is the strongest architectural decision in the system.

```mermaid
graph TB
    subgraph PlaneA["PLANE A — Next.js 15 Monolith (System of Record)"]
        UI["React 19 RSC + Server Actions<br/>12 pages, 8 action files"]
        MW["middleware.ts<br/>coarse auth gate"]
        RBAC["lib/rbac.ts<br/>5-role + where-scopers"]
        CRYPTO["lib/crypto.ts<br/>AES-256-GCM PII"]
        AUDIT["lib/audit.ts<br/>append-only AuditLog"]
        SCORE["lib/screening.ts<br/>HEURISTIC_V1 (no LLM)"]
        API["API surface = 2 routes:<br/>NextAuth + attendance CSV export"]
    end

    subgraph DB["PostgreSQL (Prisma 6.2)"]
        PG[("~28 models<br/>NO migrations dir<br/>NO backups")]
        CR[("ContractRequest<br/>poll-queue table")]
    end

    subgraph PlaneB["PLANE B — Single Claude Session (ephemeral, human-armed)"]
        AGENT["1 Claude agent<br/>role-switches 6 skills"]
        WATCH["~8 session crons<br/>die on disconnect"]
    end

    subgraph MEM["File-based Memory (no vector store)"]
        AM["Claude auto-memory<br/>16 .md files"]
        VAULT["HR Vault<br/>~100 .md, Obsidian"]
        CONT["continuity.md<br/>V/U provenance spine"]
    end

    subgraph CONN["MCP Connectors + Browser Automation"]
        SLACK["Slack"]
        GMAIL["Gmail (broken → browser fallback)"]
        MEET["Google Meet (render-fragile)"]
        DRIVE["Drive"]
        DS["DocuSign"]
        CANVA["Canva"]
    end

    HUMAN["Ammar Hanif<br/>hr@pixelette.tech<br/>+ CEO Rana"]

    UI --> MW --> RBAC
    RBAC --> CRYPTO
    RBAC --> AUDIT
    UI --> SCORE
    UI --> API
    RBAC --> PG
    CRYPTO --> PG
    AUDIT --> PG
    UI -->|"idempotent write"| CR
    CR -.->|"polled out-of-band"| AGENT
    AGENT -.->|"driveLink write-back"| CR
    AGENT --> WATCH
    AGENT --> AM
    AGENT --> VAULT
    AGENT --> CONT
    AGENT --> CONN
    CONN --> SLACK & GMAIL & MEET & DRIVE & DS & CANVA
    HUMAN -->|"arms crons daily<br/>chat approvals"| AGENT
    HUMAN -->|"acts in the app"| UI
```

**Weak points, plainly:** the handoff is a **half-loop** — the app enqueues and trusts; there is no in-app consumer, poller, timeout, or dead-letter, so a `ContractRequest` can sit `REQUESTED` forever with nothing to alert. The monolith has no seam for service extraction (fine at this scale). And the "orchestrator" is a chat session, not software.

---

## 3. AI Orchestrator — The Honest Reality

**There is no orchestrator as software.** No planner, decision-engine, task router, or state machine exists. "Orchestration" is a person opening a Claude session and the agent following a skill file's prose steps. The only machine-to-machine coordination is a **poll-based DB handoff** (`ContractRequest`, `schema.prisma:235`; `dashboard/actions.ts:9-14`) — a status column polled by a human-triggered agent, with no broker, worker, or event bus. Audited maturity: **3/10** — absent as a subsystem, and everything it does silently stops when the session drops.

The sequence below is a *real* end-of-day attendance workflow, corrected to what the code and skills actually show (pull-based, prose-reasoned, memory-persisted):

```mermaid
sequenceDiagram
    autonumber
    participant Cron as Session cron (22:15, ephemeral)
    participant Claude as Claude agent (reasoning over skill prompt)
    participant Slack as Slack connector
    participant FS as Markdown/Vault (grep retrieval)
    participant Script as repo script (mjs/ts)
    participant Prisma as Prisma / Postgres
    participant Rana as CEO Rana (chat)
    participant Cont as continuity.md

    Note over Cron: Fires ONLY if session still alive
    Cron->>Claude: trigger end-of-day sync
    Claude->>Slack: read #attendance Break/Back + check-ins
    Claude->>FS: grep roster + prior flags + exoneration notes
    Note over Claude,FS: "file-before-the-flag" is a PROSE gate<br/>(failed 6x per SKILL.md:14-18)
    Claude->>Claude: reason present/absent (non-deterministic,<br/>no eval, no confidence score, no decision log)
    Claude->>Script: run attendance write helper
    Script->>Prisma: upsert AttendanceRecord (unique[employeeId,date])
    Prisma-->>Script: ok (audited via AuditLog)
    Claude->>Rana: post EOD attendance report (chat)
    Note over Rana: some replies pre-authorized<br/>(slack-reply-autonomy) — widened blast radius
    Claude->>Cont: write session delta with [V]/[U] marks
    Note over Cont: State persists ONLY if human/agent<br/>remembers to write the delta at close
```

**Brutal read:** the control plane is human memory ("re-arm the watchers") plus prose. Every operational judgment is non-deterministic, uncited, and unlogged as a system of record. It functions when a session is live; it has none of the properties (retry, delivery guarantee, failure detection) that make an orchestrator trustworthy.

---

## 4. Agents — The De-Facto Watchers & Skills

There is **no multi-agent framework**. What exists is one session role-switching between six skill prompts plus ~eight session-scoped watchers. Their guardrail *postures* are genuinely good and consistently codified in prose (draft-only / flag-only / advisory) — but enforcement is prompt-level, not coded. Audited: agent design **5/10**.

```mermaid
graph LR
    SESSION(("Single Claude Session<br/>role-switch, ephemeral"))

    subgraph Skills["6 Skill Prompts (.claude/skills)"]
        MW["hr-meeting-watch<br/>attendance · Meet<br/>HIGHEST blast radius"]
        DG["hr-digest<br/>read/compile · low risk"]
        RN["hr-renewals<br/>DocuSign↔Drive↔roster"]
        DQ["hr-doc-qa<br/>FLAG-ONLY"]
        IN["hr-inbox<br/>DRAFT-ONLY, never send"]
        SC["hr-screen<br/>ADVISORY, human decides"]
    end

    subgraph Watchers["~8 Session Crons (die with session)"]
        W1["13:10 attendance audit"]
        W2["14:05 Fri Jummah pass"]
        W3[":07 hourly inbox sweep"]
        W4["~3min CEO-Rana DM watch"]
        W5["Adnan Upwork invoice"]
        W6["21:54 evening meeting"]
        W7["22:15 EOD sync"]
        W8["doubt-clearing reply"]
    end

    HUMAN["Ammar (arms daily)"]
    APP["Dashboard (ContractRequest)"]
    CONN["MCP connectors + Chrome"]

    HUMAN -->|re-arm each boot| SESSION
    SESSION --> MW & DG & RN & DQ & IN & SC
    MW --> W1 & W2 & W6 & W7 & W8
    IN --> W3
    SESSION --> W4 & W5
    APP -.->|poll queue| SESSION
    MW --> CONN
    RN --> CONN
    IN --> CONN
    DG --> CONN
    SESSION -->|memory delta| HUMAN
```

Risk concentration: `hr-meeting-watch` carries the highest blast radius (attendance flags reach real people and feed pay), has a documented false-positive history, and depends on the render-fragile Meet connector and the broken-Gmail browser fallback.

---

## 5. Event Flow (Real, Informal)

There is no event infrastructure — no bus, broker, webhook, retry, dead-letter, or delivery guarantee (Kafka/Rabbit/BullMQ/SQS/Redis all verified absent). "Events" are the agent waking on a timer and *pulling* sources. Audited: **3/10**.

```mermaid
flowchart TD
    A["Signal exists<br/>Slack msg / Gmail / Meet / DB row"] --> B{"Is a session<br/>live AND cron armed?"}
    B -->|No| Z["SILENT GAP<br/>no alert, no detection<br/>monitoring simply stopped"]
    B -->|Yes| C["Session cron fires on timer<br/>(PULL, not push)"]
    C --> D["Claude reads skill prompt<br/>+ grep markdown/DB"]
    D --> E{"Grepped the<br/>right source?"}
    E -->|No| F["Reason from stale context<br/>→ hallucination-by-omission<br/>(the wrongful-absent failure class)"]
    E -->|Yes| G["Connector action<br/>Slack reply / Gmail draft /<br/>Drive / DocuSign / DB write"]
    F --> G
    G --> H["Markdown memory delta<br/>+ sometimes a DB row"]
    H --> I{"Human approval<br/>in chat?"}
    I -->|"Standing pre-approval<br/>(CEO/Ammar Slack)"| J["Auto-acts — no per-msg sign-off"]
    I -->|"Requires sign-off"| K["Waits for chat yes"]
    J --> L["Done for today only"]
    K --> L
    L --> M{"ContractRequest<br/>fulfilled?"}
    M -->|"No session ran"| N["Row stuck REQUESTED forever<br/>NO reconciliation / NO alert"]
    M -->|Yes| O["driveLink written back, closed"]
```

The dashboard→agent handoff has **no closed loop in code** — the single largest operational fragility in the AI layer.

---

## 6. Memory System

Two file-based markdown tiers plus the relational system of record. **No embeddings, no vector store, no RAG** (grep for `embedding|pinecone|pgvector|rerank` returns only false positives). Retrieval is `Read`/`Grep`/`Glob`. Audited: **5/10** — the most mature part of the AI layer, but a prompt-enforced discipline, not an engineered retrieval system.

| Tier | Location | Form | Honest characterization |
|---|---|---|---|
| Claude auto-memory | `~/.claude/projects/.../memory/` | 16 flat `.md` + `MEMORY.md` index | Point-in-time notes, each self-declaring staleness. Native Claude memory, not a DB. |
| HR Vault | `Brain\HR Vault\` | ~100 `.md` (People/Topics/Rules/Plan/Sessions/State) | Hand-maintained KB with a governance protocol; no-PII-in-vault rule. |
| Continuity spine | `HR Vault\State\continuity.md` | One hand-edited master table, `[V]`/`[U]` provenance marks | The "state store," updated manually at session close. |
| System of record | `hr-dashboard` Postgres | Relational (Prisma) | The only real DB; holds **no** AI artifacts. |

**Genuine strengths:** the `[V]/[U]` verified/unverified provenance discipline, self-attested staleness, and the continuity spine are thoughtful and rare at this scale. **Brutal read:** context is lost at every session boundary; state persists only if a human writes the delta; staleness is self-attested, not enforced; nothing keeps memory and the DB in sync. It must not be called RAG or a knowledge graph — it is grep over markdown.

---

## 7. Knowledge Base & RAG

**Verdict: RAG is essentially absent — this is file-grep, not retrieval-augmented generation.** Audited: **2/10**, the lowest AI-layer score. No embeddings, no vector store (pgvector/Pinecone/Weaviate/Qdrant absent), no reranking, no retrieval pipeline, no engineered citation layer. Cited-Q&A is roadmap Phase 4, unbuilt (`ai-hr-roadmap.md:69`).

The core problem is **grounding**: because retrieval is manual grep, when the agent fails to grep the right file it reasons from stale context. This is not hypothetical — it is the **documented root cause of the repeated wrongful "absent" flags** (`hr-meeting-watch/SKILL.md:14-18`): exonerating evidence sitting on disk, never consulted. There is no enforced "cite the source file before you assert" gate; the vault's `[V]/[U]` marks are a manual, poor-man's substitute for citations.

For the stated scale (≤48 contractors), *not* building RAG is a defensible decision — but the system must be described as having no knowledge-retrieval layer, and the wrongful-flag failure class is exactly what a real grounding layer would prevent.

---

## 8. HR Modules

Of ~12 expected HRIS modules, **4 are solid, 2 partial, 5 absent/stub-only.** Nothing is faked in code — missing modules exist only as enum/event stubs or agent-layer skills. Module coverage composite: **5/10**; AI-integration-with-modules: **3/10**.

| Module | State | AI interaction (verified) | Score | Note |
|---|---|---|:--:|---|
| Directory (core) | **PRESENT (strong)** | None in-app; agent contract handoff via `ContractRequest` | 7 | AES-256-GCM PII, closed IDOR, auto-timeline; no soft-delete, validation throws. |
| Leave | **PRESENT (strong)** | None (pure working-day calc) | 7 | 2-step manager→HR chain, transactional atomic balance deduct. Best-built module. |
| Audit log (supporting) | **PRESENT (strength)** | Logs VIEW/DECRYPT/EXPORT | 8 | 32 call sites, viewer page; convention-immutable, not DB-WORM. |
| Recruitment / ATS | **PRESENT** | Deterministic heuristic scorer; `isAiGenerated=false` | 6 | Good Art. 22 guardrails; exact-match skills under-score real candidates. |
| Attendance | **PRESENT** | Ingestion agent-side (Slack→`AttendanceSource`); app stores/edits/exports | 6 | Rate-limited+audited CSV export; capture depends on external agent. |
| Calendars / Notices / Settings | **PRESENT** | None | 6 | First-class supporting modules; conventional but fine. |
| Compliance | **PRESENT (read-only)** | None (derived) | 5 | 298-line monitoring register; not a remediation/attestation engine. |
| Payroll | **PARTIAL (records ✓ / gen ✗)** | Payslip PDF is agent Canva→PDF→DocuSign; `uploadToDrive` no-op | 5 | Sound run/payslip math + 1% gross-up; PDF production lives outside app. |
| Offboarding | **PARTIAL** | None; auto-logs RESIGNED | 3 | Status enums + exit events only; no checklist/settlement calc. |
| Interviews | **PARTIAL → effectively MISSING** | Heuristic "suggested questions" | 2 | Only `CandidateStage.INTERVIEW`; no scheduling/scorecard/calendar. |
| Onboarding | **MISSING in-app** | `human-resources:onboarding` Claude skill (agent layer) | 2 | Only event stubs; real onboarding is a prompt, not software. |
| Performance | **MISSING as module** | None | 2 | Only `IncrementType.PERFORMANCE` + event type; no review/goal/rating model. |
| Learning / LMS | **MISSING** | None | 1 | Two event-type enums, nothing else. |
| Benefits | **MISSING** | None | 1 | No benefits/enrollment model at all. |

---

## 9. Database

Sound relational core, unsafe operational lifecycle. **Consistency 7/10** (the high point): correct `$transaction` use, atomic `{increment}` inside tx, FK integrity, composite uniques (`AttendanceRecord @@unique([employeeId,date])`, `Payslip @@unique([payrollRunId,employeeId])`), `Decimal(14,2)` money. **Performance 6/10:** reasonable FK/status/date indexes, textbook singleton client; pooling delegated to host (Neon `DATABASE_URL`/`DIRECT_URL`), no partitioning on unbounded `AttendanceRecord`/`AuditLog`. **Resilience 2/10 (the defect zone):** **no `prisma/migrations/`** (verified — `db push` only, no rollback, drift guaranteed); **no backups** (no dump/PITR/policy in repo); **no soft-delete** — hard `onDelete: Cascade` throughout means deleting one Employee vaporizes contracts, payslips, leave, attendance, *and* the audit/timeline meant to prove what happened. Migrations and backups are the two absolute blockers before any production use.

---

## 10. API

The HTTP surface is **two route handlers only**: `api/auth/[...nextauth]` and `api/attendance/export` (authenticated CSV `GET`, `force-dynamic`, rate-limited, audited — the best-guarded endpoint, which is itself telling). Everything else is Next.js **Server Actions**. Mutation surface is genuinely strong: every action independently re-checks session + role (authz does not rely on hidden UI), single-record reads are scope-filtered (IDOR closed), all access is parameterized Prisma (zero raw SQL), CSRF covered by framework defaults. **Missing (3/10):** no health/readiness/liveness endpoint; **no agent callback/webhook API** — the agent closes `ContractRequest` by writing directly to the DB out-of-band with no server-side mediation; no versioned integration API; no idempotency beyond one table; no stuck-request/timeout job. Server-action Zod failures **throw** to the error boundary rather than returning structured field errors — secure but a poor API/UX contract.

---

## 11. Security

Above-average for a small HR app, not enterprise-grade. Section mean **~5.0/10**. **Real strengths:** two-layer 5-role RBAC enforced at the query layer with `where`-scopers and closed IDOR (8/10 — the standout); AES-256-GCM field-level PII with per-value IV, auth tag, prod hard-fail; strong CSP/HSTS/COOP/XFO headers; Zod + Prisma-only (no raw SQL, no `dangerouslySetInnerHTML`); broad genuinely-fired audit coverage. **Genuinely risky:** (1) **MFA absent** at app level (delegated to Google, unverifiable — a control gap for PII/payroll); (2) **rate-limiting effectively absent** in production (in-memory, serverless-ineffective, one endpoint; login + mutations unthrottled); (3) **PII encryption is manual/comment-tagged** with no Prisma middleware — one forgotten `encryptPII()` = silent plaintext at rest; (4) **`decryptPII` fails open** — non-`v1:` values pass through as plaintext, decrypt failure returns `null` silently; (5) `allowDangerousEmailAccountLinking:true` is a latent takeover footgun; (6) "immutable audit log" is convention, not DB-WORM. No secret vault/KMS; no SAML/multi-IdP; no ABAC/policy engine; no Zero-Trust.

---

## 12. Observability

**The weakest domain by a wide margin — mean ~1.0/10.** Application logging is `console.error/warn` plus the compliance `AuditLog`; audit-write and connector failures are swallowed to console. **Metrics: 1/10** (no Prometheus/StatsD/OTel — zero latency/error/saturation signal). **Distributed tracing: 0/10** (none). **Alerting: 0/10** (no Sentry/Datadog/PagerDuty — nothing pages a human on error or intrusion). **Health checks: 1/10** (no `/health`; the `ContractRequest` handoff has no closed loop). **Agentic-runtime monitoring: 1/10** ("crons die with session," re-armed by hand, no watchdog). The compliance consequence is direct: with no detection capability, **GDPR Art. 33's 72-hour breach-notification duty cannot be met** — a breach would be undetectable until externally reported. SOC 2 CC7.1–CC7.4 is essentially unmet; a Type II report is not achievable in the current state.

---

## 13. Scalability

Audited **4/10** — appropriate and honest for ≤48 contractors, but the ceilings are concrete and low. Hard limits: the in-memory rate limiter is per-instance and meaningless the moment >1 serverless instance runs; there is **no async backbone** (no bus/broker/worker) — all heavy/side-effectful work is punted to a single ephemeral human-armed session with no horizontal story; no app-owned pooling; no partitioning on unbounded `AttendanceRecord`/`AuditLog`; and **no observability means no signal for when to scale** or that anything is degrading. The transactional app would scale fine vertically at this size; the *ops layer* is the bottleneck and has a bus factor of one. Replication: cannot verify with the available system information (infra-level, no in-repo evidence).

---

## 14. Compliance

Section mean **~3.5/10** — one exemplary control, broad gaps elsewhere.

- **GDPR Art. 22 (automated decisions): 8/10** — best-in-class for scale. Screening is decision-support only, every stage move is human, rejection requires a reason ≥3 chars, scorer is transparent, `isAiGenerated=false`. The documented rejection of an "AI-CHRO orchestrator" as a compliance regression is exactly what a regulator wants to see. **Bank it — but any future LLM drop-in behind the same contract needs a DPIA before it silently enters Art. 22(1) territory.**
- **Data residency / transfer (PK ↔ UK): HIGH, unverified.** UK-GDPR treats Pakistan as a third country with no adequacy decision. If UK personal data is processed/accessed from PK without an IDTA/SCC + TRA, that is an Art. 44 violation. Nothing in-repo evidences a residency or transfer control. **Cannot verify with the available system information** — confirm DB region and transfer mechanism before any production processing.
- **Erasure + retention (Art. 15/17, 5(e), 30): 2/10, mutually broken.** No DSAR export/erasure workflow; the only erasure primitive is a destructive hard-delete that also cascades away the audit/timeline needed to *evidence* lawful erasure — while simultaneously risking destruction of UK/PK statutory payroll records (UK: 6 years).
- **Change management: 2/10** — `db push` + no migration history fails ISO 27001 A.12.1.2 and SOC 2 CC8.1; incident forensics ("what changed, when") are unanswerable.
- **ISO 27001 / 42001 / SOC 2:** technical controls partially present but no ISMS, risk register, SoA, AIMS artifacts, model/eval/prompt registry, or monitoring. Supply chain: `npm audit` in CI and pinned versions, but no SBOM/SCA/signature verification.

---

## 15. Failure Analysis

Severity reflects blast radius × likelihood × detectability. Ranked.

| Sev | Failure point | Scenario | Fix |
|---|---|---|---|
| **CRIT** | Ephemeral agentic runtime (`SKILL.md:25`) | Laptop sleeps at 13:05 → 13:10 attendance audit, inbox sweep, CEO-DM watch all evaporate with no alert; monitoring silently stopped. | Durable scheduler (`/api/cron`, hosted scheduler, or small always-on service) + dead-man's-switch. |
| **CRIT** | Single-agent SPOF (`hr-agentic-skills.md:10`) | Ammar offline one day → `ContractRequest` rows sit `REQUESTED`, new-hire contract never drafted, nothing alerts. Bus factor of one. | Second operator + runbook; scheduled-task fallback for critical watchers. |
| **CRIT** | No committed migrations (`db push`) | A `db push` retypes a column the app still reads → payroll/attendance corrupted with no rollback, no history to diff. | Adopt `prisma migrate` with committed, reviewed migrations before any prod cutover. |
| **CRIT** | No backups (none in repo) | Volume lost (disk failure, bad `db push`, cascade delete) → every payslip/leave/attendance record gone, zero recovery. | Automated encrypted dumps + periodic restore drills. |
| **CRIT** | Prose-only safety controls (`SKILL.md:14-18`) | On a sampling gap the agent again flags a punctual employee absent; a pre-authorized Slack reply reaches a person without human sign-off. Already failed 6×. | Coded gate: require cited on-disk evidence before any absent flag; enforce carve-outs in code. |
| **CRIT** | Manual PII encryption, no middleware (`crypto.ts`) | A new/agent write path stores `nationalId`/`iban` without `encryptPII` → plaintext at rest; `decryptPII` passthrough hides it; no test catches it. | Prisma `$extends` middleware that encrypts/decrypts tagged fields at the ORM layer. |
| **HIGH** | Hard-delete cascades, no soft-delete | Operator deletes a departed contractor → contracts, payslips, attendance, and the audit trail all vanish; no backup to restore. | `deletedAt` soft-delete + retention windows + legal-hold; make audit/event tables non-cascading. |
| **HIGH** | `decryptPII` fails open (`crypto.ts:52-66`) | Prod deployed without key/migration → unencrypted fields "just work," rotated fields silently become `null`; config error invisible. | Fail-closed: throw on non-`v1:` and on decrypt failure; alert. |
| **HIGH** | Rate-limiting ineffective in prod | Attacker hammers login/enumeration; per-lambda buckets reset on cold start → no brute-force defense on the auth surface. | Shared store (Upstash/KV) across login + mutating actions. |
| **HIGH** | No approvals engine (`slack-reply-autonomy`) | Agent misreads context and, under standing pre-authorization, sends a wrong Slack commitment to the CEO; no coded checkpoint, no durable record. | Approvals table (action, payload, requester, approver, decision, ts) enforced before side effects. |
| **HIGH** | Open-loop `ContractRequest` handoff | No timeout/retry/dead-letter/alert; requests accumulate while compliance keeps flagging "missing contract" and nothing reconciles. | Staleness check + alert on stuck rows (folds into observability). |
| **HIGH** | Zero automated tests | A refactor breaks leave-balance decrement, 1% gross-up, or an RBAC `where`-clause; nothing catches it before it hits real pay. | Unit tests on crypto round-trip, screening, working-day calc, payroll math + RBAC boundary tests. |
| **HIGH** | Broken Gmail / render-fragile Meet | DOM selector changes → inbox triage silently returns nothing; Meet won't render → attendance inferred from Slack only. | Per-connector health probe distinguishing "nothing to report" from "pipe broken." |
| **MED** | Audit "immutability" is convention | ADMIN/DB-op or `seed.ts deleteMany` wipes audit rows to hide an action; the compliance claim is false under scrutiny. | Insert-only grants / append-only trigger / hash-chaining. |
| **MED** | Server-action Zod throws | Operator mistypes one field in a long form → thrown error page, entered work lost. | Return structured field-level validation results. |
| **MED** | Screening under-scores candidates | "NodeJS"/"React.js" miss exact-match set membership → strong candidate banded low (decision-support noise). | Synonym/fuzzy skill matching; cross-currency salary normalization. |
| **MED** | No secret vault/KMS | Working tree backed up unencrypted → PII key + DB creds travel together, defeating field encryption; no rotation path. | KMS reference + re-encryption routine. |
| **LOW** | CSP `'unsafe-inline'`, no MFA at app, a11y gaps, no partitioning/replicas | XSS backstop weakened; single-factor if Google MFA off; SR users get bare numbers; growth ceilings. | Nonces; app-layer MFA on ADMIN/HR/CEO; `role="progressbar"`; partition at scale. |

---

## 16. Brutal Report Card

Scores 0–10. Weighting reflects enterprise-audit materiality (correctness/security/compliance weighted heaviest).

| Dimension | Score | Weight | One-line justification |
|---|:--:|:--:|---|
| Architecture | 6 | 10% | Clean, deliberate two-plane boundary with secrets out of the web tier — but a half-loop handoff and an ephemeral chat-session "orchestrator." |
| AI Design | 3 | 8% | No AI in-app; a single human-armed session following markdown prompts. Honest, appropriate for scale, but not engineered. |
| Agent Design | 5 | 7% | Well-scoped roles with genuinely good prose guardrails, undermined by ephemerality and a documented false-flag history. |
| Memory | 5 | 6% | Disciplined file-based markdown with real `[V]/[U]` provenance — but lossy at every session boundary, no index, human-dependent. |
| RAG | 2 | 6% | Essentially absent; grep over markdown with no grounding gate — the root cause of the wrongful-absent failures. |
| Security | 5 | 13% | Above-average RBAC + field encryption + audit; no MFA, no real rate-limiting, no vault, fail-open crypto, convention-only immutability. |
| Scalability | 4 | 7% | Fine at ≤48 contractors; per-instance limiter, no async backbone, single-session ops bottleneck, no scaling signal. |
| Performance | 6 | 6% | Correct indexes, `Decimal` money, atomic tx; no pooling/partitioning owned in-repo, no benchmarks. |
| Maintainability | 5 | 8% | Small, legible, modular, single write paths — but zero tests and no migrations violate the repo's own CLAUDE.md. |
| Observability | 1 | 10% | Near-absent: no metrics, tracing, alerting, or health checks; silent failure is the default mode. |
| Compliance | 4 | 10% | Exemplary Art. 22; weak-to-absent on residency, erasure/retention, change-management, SOC 2. |
| UX | 5 | 4% | Real accessibility intent and polish, undercut by thrown-error validation and one-click leave reject. |
| HR Functionality | 5 | 5% | 4 solid modules, 2 partial, 5 absent — honest but half the HRIS surface missing. |
| **Overall (weighted)** | **≈4.4 / 10** | 100% | A tight, above-average *internal HR tool* with genuine core strengths — not a production-ready enterprise AI OS. |

*Weighted overall = Σ(score×weight) ≈ 4.4.* The number is dragged down primarily by observability (1), RAG (2), and AI design (3) against heavy weights — precisely the gap between what the system is branded as and what it engineering-verifiably is.

---

## 17. Missing Components

Verified-absent, ordered by business impact. (Deliberate, correct absences are listed separately at the end so a sound decision is not mistaken for a gap.)

| Component | Why it should exist | Business impact of absence |
|---|---|---|
| **Durable scheduler / always-on worker** | Payroll-adjacent monitoring must survive a laptop sleep or restart. | Root cause of the three worst findings; monitoring stops silently and unpredictably. |
| **Backup & DR (dumps, PITR, restore drills)** | A system of record for payroll + PII cannot exist without recoverability. | Any volume loss or cascade delete is unrecoverable — total loss of financial/personnel records. |
| **Committed migration history** | Reproducible, reviewable, rollback-able schema evolution. | Unsafe deploys, environment drift, corruption with no reverse path. |
| **Observability + dead-man's-switch** | Detect a dead cron, down connector, or stuck queue; satisfy Art. 33 detection. | Every silent failure stays silent; breach undetectable within 72h. |
| **Automated test suite** | Guard PII crypto, RBAC, leave math, payroll gross-up. | Silent regressions ship straight to people's pay and leave; violates own CLAUDE.md. |
| **Enforced PII-encryption boundary (Prisma middleware)** | Convert a discipline into a guarantee; fix fail-open decrypt. | Silent plaintext PII at rest, invisible until a leak. |
| **Formal approvals engine** | A logged, enforced gate before side-effectful actions. | One agent misread produces an un-gated external action with no durable record. |
| **Soft-delete + retention + legal-hold** | Regulated data needs retention, not destruction; evidence lawful erasure. | Accidental deletion vaporizes payslips, contracts, and tamper-evidence. |
| **DB-enforced audit immutability (WORM/hash-chain)** | Make the "immutable" claim survive audit. | Tamper-evidence can itself be tampered with. |
| **Shared, effective rate limiting** | Brute-force/enumeration defense on auth + mutations. | No protection on a system holding national IDs, IBANs, salaries. |
| **Queue reconciliation / stuck-request alerting** | Close the open handoff loop. | New hires go without contracts while nothing reconciles. |
| **Secret vault / KMS with rotation** | Separate keys from data; enable rotation. | Key compromise defeats all field encryption at once. |
| **Connector health monitoring + fallbacks** | Distinguish "nothing to report" from "pipe broken." | Comms and attendance capture degrade silently. |
| **Business modules as software** (Onboarding, Performance, Learning, Benefits, standalone Interviews/Offboarding) | Auditable, repeatable HR processes as headcount grows. | Today they run on prose and operator memory — non-auditable, invisible to compliance. |
| **DSAR automation, retention automation, SBOM, data-residency control** | GDPR access/erasure, storage limitation, supply-chain provenance, lawful transfer. | Obligations serviced by hand or unmet; unproven cross-border compliance. |

**Deliberately absent — correctly (do NOT build):** formal AI orchestrator / multi-agent framework (explicitly rejected as an Art. 22 regression), event bus/broker (a Postgres work-table is right-weight), RAG/vector store, MLOps/model registry, ABAC/Zero-Trust/mTLS. At ≤48 contractors these would be over-engineering.

---

## 18. Recommendations

| Priority | Recommendation | Effort | Expected impact |
|---|---|:--:|---|
| **Critical** | Confirm & lock **data residency + UK↔PK transfer mechanism** (IDTA/SCC + TRA) before any prod processing of UK personal data. | S | Removes an Art. 44 legal exposure that could halt operations. |
| **Critical** | Adopt **committed Prisma migrations**; retire `db push` and ad-hoc fix scripts. | M | Restores change-control, safe deploys, rollback, forensics. |
| **Critical** | Implement **automated encrypted backups + tested restore drills**. | M | Converts an existential data-loss risk into a recoverable one. |
| **Critical** | Stand up a **durable scheduler + dead-man's-switch** for the critical watchers. | M | Collapses the ephemeral-runtime, SPOF, and stuck-queue findings at once. |
| **High** | **Enforce PII encryption via Prisma `$extends`** and make `decryptPII` fail-closed. | M | Turns the crypto discipline into a guarantee; closes fail-open leak. |
| **High** | Add **minimum observability**: error tracking, health endpoint, heartbeat/alerting on missed watcher windows and stuck `ContractRequest` rows. | M | Makes silent failures loud; enables Art. 33 detection. |
| **High** | Write **tests** for crypto round-trip, RBAC boundaries, leave-balance mutation, payroll gross-up, screening (pure, trivially testable). | M | Machine-verifies the correctness-critical code that currently rests on manual review. |
| **High** | **Soft-delete + retention schedule + legal-hold**; make audit/event tables non-cascading. | M | Fixes the erasure-vs-retention double failure; preserves tamper-evidence. |
| **High** | **MFA on ADMIN/HR/CEO** (app-enforced or verified IdP policy); remove `allowDangerousEmailAccountLinking`. | S | Closes the most-cited SOC 2/ISO access-control gap. |
| **High** | **Shared rate limiting** (Upstash/KV) on login + mutating actions. | S | Real brute-force/enumeration defense on a PII/payroll surface. |
| **Medium** | **Formal approvals engine** (logged gate) for side-effectful agent actions; encode the standing-approval carve-outs. | M | Bounds blast radius; produces audit evidence for every crossing. |
| **Medium** | **DB-enforced audit immutability** (insert-only grants / append-only trigger / hash-chain); correct the SECURITY-CHECKLIST overstatement. | S | Makes the "immutable" claim audit-defensible. |
| **Medium** | **Second operator + runbook** for "agent down"; document re-arm procedure. | S | Removes the single point of human failure. |
| **Medium** | Return **structured Zod validation errors**; add **DSAR export/erasure** routines and **SBOM** in CI. | M | Fixes the systemic form-UX defect; closes GDPR/supply-chain operational gaps. |
| **Low** | CSP nonces (drop `'unsafe-inline'`); a11y fixes (`role="progressbar"`, focus trap, skip-link, contrast); leave-reject reason+confirm; synonym/cross-currency screening. | M | Hardens XSS backstop, WCAG, destructive-action safety, screening fairness. |

---

## 19. Closing Verdict

**Is this production-ready for enterprise? No — and it does not claim to be, which is its saving grace.** What has actually been built is a genuinely above-average small-team HR application: query-layer RBAC with closed IDOR, real AES-256-GCM field encryption, correct transactional integrity, and a broadly-exercised audit log are strengths most teams miss, and the GDPR Art. 22 governance is exemplary. But the honest core is a conventional Next.js/Prisma/Postgres dashboard with **zero AI in it**, wrapped by a single ephemeral Claude session whose "agentic infrastructure" is markdown prompts, grep retrieval, and hand-armed session crons that die on disconnect. That ops layer carries production responsibilities — attendance, payroll signals, PII, CEO comms — on prose-level controls that have already failed six times by the system's own record, with no observability to notice when they fail, no backups if data is lost, no migration history to deploy safely, and no tests over the code that computes people's pay. For a 1–2-person HR function managing ≤48 contractors, this is a defensible, refreshingly un-over-engineered tool. As an "enterprise AI Operating System," it is neither enterprise-grade nor an AI system nor an OS — and it must not touch real payroll data at scale until migrations, backups, tests, an enforced encryption boundary, and a monitored durable runtime exist. Fix those, and the solid core underneath is worth building on.