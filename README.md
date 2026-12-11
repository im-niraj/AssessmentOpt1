# Multi-Agent Onboarding Case Reviewer

A full-stack TypeScript monorepo (`shared/`, `backend/`, `frontend/`) implementing a policy-gated, human-in-the-loop **Multi-Agent KYC/AML Onboarding Case Reviewer** built with React (Vite), Node.js, Express, Zod, and SQLite.

---

## 1. Setup & Run Instructions

### Prerequisites
- **Node.js** `>= 20` (tested on Node `v22.x`)
- **npm** `>= 10`

### Installation & Environment Configuration
```bash
# 1. Install all workspace dependencies (shared, backend, frontend)
npm install

# 2. Create local environment file from sample (defaults to deterministic MockLLMProvider)
cp .env.sample .env
```

`.env.sample` defines:
- `PORT=3001` — Backend Express API port
- `DB_PATH=./data/onboarding.db` — SQLite database path (gitignored)
- `AI_PROVIDER=mock` — `mock` (default, deterministic, zero external dependencies) or `openai`
- `OPENAI_API_KEY=` — Only required when `AI_PROVIDER=openai` (optional `OPENAI_MODEL`, defaults to `gpt-4o-mini`)

### Seed Synthetic Data
```bash
npm run db:seed
```
Seeds 3 synthetic onboarding cases from `data/sample-cases.json` into SQLite:
1. **`ONB-2026-0001` (`case_clean_001`)** — Clean, low-risk salaried applicant with complete documents and unexpired passport.
2. **`ONB-2026-0002` (`case_mismatch_002`)** — Missing Proof of Address & Proof of Income + Government ID name/DOB/number mismatch.
3. **`ONB-2026-0003` (`case_highrisk_003`)** — High-risk business owner with PEP status, adverse media hit, high-risk jurisdiction, cash-intensive business, missing Source of Wealth, and expired passport.

### Run Dev Servers
Start the backend and frontend in separate terminals:
```bash
# Terminal 1: Backend API on http://localhost:3001
npm run dev:backend

# Terminal 2: Frontend Vite UI on http://localhost:5173 (proxies /api -> localhost:3001)
npm run dev:frontend
```
Open [http://localhost:5173](http://localhost:5173) to test the full end-to-end workflow.

### Verify Build, Typecheck & Tests
```bash
# Strict TypeScript checks across shared, backend, and frontend
npm run typecheck

# Production build of all workspaces
npm run build

# Run Vitest backend integration tests
npm test
```

---

## 2. Architecture Overview

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                     React + Vite Frontend (frontend/)                   │
│  Case Selector | Create Form | JSON Upload | Policy Mode | Trace Viewer │
└──────────────────────────────────┬──────────────────────────────────────┘
                                   │ HTTP/JSON (/api/*)
┌──────────────────────────────────▼──────────────────────────────────────┐
│                   Express REST API (backend/src/app.ts)                 │
│  GET/POST /api/cases | POST /api/cases/:id/review                       │
│  GET /api/runs/:runId | POST /api/runs/:runId/decision                  │
└──────────────────────────────────┬──────────────────────────────────────┘
                                   │
┌──────────────────────────────────▼──────────────────────────────────────┐
│             Supervisor Orchestrator (backend/src/orchestrator.ts)       │
│  State Machine: PENDING -> RUNNING -> AWAITING_HUMAN_APPROVAL|COMPLETED │
│  Zod Handoffs | <=2 Retries/Agent | Max-Step Guard | Graceful Fallback  │
├─────────────────────────────────────────────────────────────────────────┤
│  1. DocumentCompletenessAgent   ──┐                                     │
│  2. IdentityConsistencyAgent    ──┼──► 4. RecommendationAgent           │
│  3. RiskIndicatorAgent          ──┘           │                         │
│        (Pluggable LLMProvider: Mock | OpenAI) │                         │
│                                               ▼                         │
│                    Policy Gate (backend/src/policyGate.ts)              │
│      Separates AI Recommendation (advisory) from Executable Action      │
└──────────────────────────────────┬──────────────────────────────────────┘
                                   │
┌──────────────────────────────────▼──────────────────────────────────────┐
│                    SQLite Persistence (backend/db/)                     │
│   cases | workflow_runs | agent_traces | action_audit_log               │
└─────────────────────────────────────────────────────────────────────────┘
             ▲ Shared strict TypeScript + Zod contracts (shared/types.ts)
```

### Workspace Layout
- **`shared/` (`@onboarding/shared`)** — Single source of truth for strict TypeScript types and runtime Zod schemas (`OnboardingCase`, workflow state machine transitions, agent output contracts, policy gate schemas, REST API DTOs).
- **`backend/` (`@onboarding/backend`)** — Express REST API, SQLite schema/repository/seed script, pluggable LLM provider, `Agent<TIn, TOut>` abstraction, 4 specialist agents, supervisor orchestrator, policy gate, and Vitest test suite.
- **`frontend/` (`@onboarding/frontend`)** — React + Vite compliance workbench wired directly to the Express API.
- **`data/`** — Synthetic onboarding test cases (`data/sample-cases.json`) and local SQLite database file (`*.db`, ignored by Git).

---

## 3. Agent Responsibilities

Every agent implements the explicit `Agent<TIn, TOut>` interface (`id`, `name`, `role`, `goal`, `inputSchema`, `outputSchema`, `execute(input, ctx)`) in `backend/src/agents/base.ts`:

| Agent | Role | Goal | Input Contract (Zod) | Output Contract (Zod) |
| :--- | :--- | :--- | :--- | :--- |
| **`DocumentCompletenessAgent`** | KYC Document Intake Specialist | Verify all mandatory documents for the applicant type and risk tier are provided, readable, unexpired, and free of discrepancies. | `{ onboardingCase }` | `DocumentCompletenessOutputSchema`: `passed`, `completenessScore`, `requiredDocuments`, `missingDocuments`, `problematicDocuments[]`, `findings[]`, `confidence`, `summary` |
| **`IdentityConsistencyAgent`** | Identity Verification Specialist | Cross-check applicant profile data against government ID fields, OCR extractions, and expiry dates to detect mismatches or expired credentials. | `{ onboardingCase }` | `IdentityConsistencyOutputSchema`: `passed`, `isExpired`, `hasMismatch`, `mismatchedFields[]`, `findings[]`, `confidence`, `summary` |
| **`RiskIndicatorAgent`** | AML & Compliance Risk Analyst | Evaluate PEP status, sanctions hits, adverse media, high-risk jurisdictions, cash-intensive activity, and income/volume anomalies to score risk and EDD needs. | `{ onboardingCase }` | `RiskIndicatorOutputSchema`: `riskLevel` (`LOW\|MEDIUM\|HIGH\|CRITICAL`), `riskScore` (0–100), `flags[]`, `requiresEnhancedDueDiligence`, `findings[]`, `confidence`, `summary` |
| **`RecommendationAgent`** | Senior Onboarding Decision Synthesizer | Synthesize the 3 specialist outputs into a single structured onboarding recommendation with clear rationale and confidence. | `{ onboardingCase, documentCompleteness, identityConsistency, riskIndicator }` | `RecommendationOutputSchema`: `decision` (`APPROVE\|REJECT\|REFER_FOR_MANUAL_REVIEW`), `riskLevel`, `rationale`, `confidence`, `keyExceptions[]`, `findings[]` |

---

## 4. Workflow & Orchestration Approach

### State Machine
Defined in `shared/types.ts` and enforced on every update via `canTransitionWorkflowStatus`:
- `PENDING` → `RUNNING` | `FAILED`
- `RUNNING` → `AWAITING_HUMAN_APPROVAL` | `COMPLETED` | `FAILED`
- `AWAITING_HUMAN_APPROVAL` → `RUNNING` | `COMPLETED` | `FAILED`
- `COMPLETED` & `FAILED` are terminal states (re-submitting a decision to a completed run returns HTTP `409`).

### Typed Handoffs & Persistence
- Before every agent call, the orchestrator validates inputs with `agent.inputSchema.parse(...)`; after execution, it validates outputs with `agent.outputSchema.parse(...)`.
- The `RecommendationAgent` only receives the strictly validated typed outputs of the three upstream specialist agents.
- Every single attempt (both `COMPLETED` and `FAILED`) is persisted to `agent_traces` with `step_order`, `attempt`, `duration_ms`, `findings_json`, `confidence`, `input_json`, `output_json`, and `error_message`.
- Every workflow transition, retry, fallback, policy evaluation, and human decision is appended to `action_audit_log`.

### Retries, Termination & Graceful Fallback
- **Retries:** Each agent step retries up to **2 times** (3 total attempts) on runtime errors or malformed/schema-invalid LLM output.
- **Max-Step Termination:** A supervisor step budget (`maxSteps`, default `12`) caps total step executions across the run so runaway retry loops cannot occur.
- **Graceful Fallback:** If an agent exhausts retries (testable via `simulateFailureAgent`), the orchestrator does **not** blindly approve or crash silently—it logs `AGENT_FALLBACK_TRIGGERED`, synthesizes a safe fallback recommendation (`REFER_FOR_MANUAL_REVIEW`, `confidence: 0`, `hasAgentFailures: true`), and routes through the Policy Gate, which pauses the workflow at `AWAITING_HUMAN_APPROVAL`.

### Policy Gate Separation of AI Recommendation vs. Executable Action
`backend/src/policyGate.ts` strictly decouples what the AI *recommends* (`recommendedDecision`) from what the system *executes* (`finalDecision`):
- **`HUMAN_APPROVAL_REQUIRED`:** Always pauses at `AWAITING_HUMAN_APPROVAL` with `finalDecision = null` until a human submits a decision via `POST /api/runs/:runId/decision`.
- **`HUMAN_REVIEW_ON_EXCEPTION`:** Auto-executes `APPROVE` **only if all four gates pass**:
  1. AI recommendation is `APPROVE`
  2. Assessed risk level is `LOW`
  3. Zero agent failures and zero verification/risk exceptions
  4. Recommendation confidence `>= 0.85`
  Otherwise, execution is withheld and the case escalates to `AWAITING_HUMAN_APPROVAL`.

---

## 5. Assumptions, Completed Functionality & Known Limitations

### Assumptions
- Onboarding documents are represented as structured metadata and simulated OCR extractions rather than raw binary file storage or live OCR pipelines.
- `MockLLMProvider` is the default so the entire application and test suite run deterministically offline without API keys, while `OpenAILLMProvider` is supported via `.env`.
- Case reviews execute synchronously within `POST /api/cases/:id/review` for immediate interactive UX; in production this would be queued asynchronously.

### Completed Functionality
- Full TypeScript monorepo (`shared/`, `backend/`, `frontend/`) with strict compiler settings and Zod contracts.
- SQLite schema (`cases`, `workflow_runs`, `agent_traces`, `action_audit_log`) and idempotent seed script with 3 synthetic cases.
- Pluggable `LLMProvider` (`MockLLMProvider` + `OpenAILLMProvider`), explicit `Agent<TIn, TOut>` framework, and 4 specialized agents.
- Supervisor state machine with Zod handoffs, 2x retries, max-step guard, `simulateFailureAgent`, graceful fallback, and full trace/audit persistence.
- Policy gate enforcing `HUMAN_APPROVAL_REQUIRED` vs `HUMAN_REVIEW_ON_EXCEPTION`.
- Express REST API (`GET/POST /api/cases`, `POST /api/cases/:id/review`, `GET /api/runs/:runId`, `POST /api/runs/:runId/decision`).
- 3 Vitest end-to-end integration tests verifying auto-execution, human-approval pause/resume, and failure retries + fallback.
- Interactive React dashboard with seeded case selection, case creation modal, JSON file upload, autonomy mode & failure simulation controls, all 6 case sections, AI Recommendation vs. Executed Action banner, Execution Trace timeline, Audit Trail, and Human Approve/Reject/Escalate actions.

### Known Limitations
- **No authentication / RBAC:** Reviewer identity (`reviewerId`) is user-supplied in the UI rather than bound to an authenticated SSO/JWT session.
- **Local SQLite & single-process execution:** Suitable for local development and single-node prototypes, not multi-replica horizontal scaling.
- **No real external KYC/AML connectors:** Watchlist/sanctions/PEP/OCR checks rely on structured case fields rather than live APIs (e.g., Onfido, Alloy, ComplyAdvantage, Dow Jones).
- **Prompt/schema drift testing for live LLMs:** `OpenAILLMProvider` relies on JSON mode + Zod validation/retries, without a dedicated live-LLM evaluation harness yet.

---

## 6. Security Considerations

- **Strict Schema Validation:** All API inputs, agent handoffs, and LLM responses are validated with Zod before use or persistence, preventing mass-assignment and malformed-payload injection.
- **Parameterized SQL Queries:** Every SQLite query in `backend/src/repository.ts` and `backend/db/seed.ts` uses bound parameters (`@param` / `?`), eliminating SQL injection risk.
- **Separation of Advisory AI from Action Execution:** The LLM never mutates case status directly; all state changes pass through the deterministic `policyGate.ts` and state machine guards.
- **Secrets Hygiene:** `.env` and `*.db` are excluded in `.gitignore`; `.env.sample` documents configuration without embedding credentials.
- **Production Security Additions Needed:** PII field-level encryption at rest (DOB, tax ID, passport numbers), TLS in transit, authenticated RBAC with separation of duties (makers vs. checkers), append-only tamper-evident audit storage, prompt-injection hardening when passing untrusted applicant free-text to LLMs, and rate limiting.

---

## 7. How the Solution Would Be Productionised

1. **Database & Migrations:** Migrate from SQLite to managed PostgreSQL with versioned migrations (Prisma/Drizzle/Knex), row-level encryption for PII, and append-only audit log partitioning/retention aligned with AML regulations (5–7 years).
2. **Asynchronous Durable Orchestration:** Move `ReviewOrchestrator` onto a durable execution engine (e.g., Temporal, BullMQ, or AWS Step Functions) so long-running LLM and external KYC API calls survive worker restarts, support webhook callbacks, and scale horizontally; push live status updates to the UI via SSE or WebSockets.
3. **Real External Integrations:** Replace synthetic OCR/watchlist fields with real document verification (OCR/liveness), sanctions/PEP/adverse-media screening APIs, and corporate registry lookups wrapped behind idempotent tool adapters with circuit breakers.
4. **Observability & Compliance Governance:** Emit OpenTelemetry traces/metrics per agent step (latency, token usage, retry rates, fallback rates, human override rates), centralize structured logs with PII redaction, and version prompts/policies alongside every `workflow_run` for regulatory reproducibility.
5. **Security & Access Control:** Add OIDC/SSO authentication, role-based access control (Compliance Analyst vs. Senior MLRO vs. Auditor), four-eyes approval for high-risk overrides, API rate limiting, and automated secret rotation.
6. **CI/CD & Automated Evals:** Run unit, contract, and golden-dataset regression evals on every prompt/model/policy change before deployment.

---

## 8. How Autonomy Could Be Increased Safely Over Time

Autonomy should expand incrementally based on measured precision, calibration, and audit evidence rather than all at once:

1. **Stage 1 — Shadow Mode:** Run agents alongside human reviewers with zero automated actions; measure agreement rate, false-approve rate, and false-escalate rate across a representative historical dataset.
2. **Stage 2 — `HUMAN_APPROVAL_REQUIRED` (Co-Pilot):** Present structured agent findings and recommendations to officers; log every human override and rationale to build a labeled calibration dataset.
3. **Stage 3 — `HUMAN_REVIEW_ON_EXCEPTION` (Narrow Auto-Approve):** Enable straight-through processing strictly for low-risk, standard-jurisdiction, zero-exception cases above a calibrated confidence threshold (`>= 0.85`), backed by random QA sampling (e.g., 5–10% post-decision human audits).
4. **Stage 4 — Risk-Tiered Progressive Autonomy:**
   - Introduce granular policy rules per customer segment, jurisdiction, and transaction limit.
   - Keep **hard non-delegable red lines** always human-gated: PEP hits, sanctions matches, adverse media, high-risk jurisdictions, expired/mismatched IDs, and agent failures/fallbacks.
   - Auto-send non-destructive follow-up requests (e.g., automated "request clearer Proof of Address" workflow) before expanding final disposition autonomy.
5. **Continuous Guardrails & Rollback:** Track human override rate, confidence calibration drift, and QA defect rate in real time; trigger automatic circuit-breaker fallback back to `HUMAN_APPROVAL_REQUIRED` if error/override thresholds breach SLA.

---

## 9. AI Development Tools Used & Personal Architectural Decisions

### AI Development Tools Used
- Used **Antigravity** (AI coding assistant) iteratively across three structured milestones (scaffolding & schemas → backend multi-agent engine & tests → React dashboard & documentation) to accelerate boilerplate generation, Zod contract authoring, test scaffolding, and UI styling.

### Key Architectural & Implementation Decisions Made Personally
- **Monorepo Shared Contract Strategy (`shared/types.ts`):** Enforced a single Zod + TypeScript contract shared across backend API validation, agent handoffs, SQLite check constraints, and frontend types so schema drift is caught at compile time and runtime.
- **Explicit Separation of Advisory AI vs. Executable Action (`policyGate.ts`):** Designed the Policy Gate as a pure, deterministic, unit-testable module separate from the LLM/agents so compliance policy guarantees (e.g., never auto-approving on exceptions, low confidence, or agent failures) do not depend on LLM prompt compliance.
- **Deterministic Offline-First `MockLLMProvider`:** Made `AI_PROVIDER=mock` the default behind a clean `LLMProvider` interface so reviewers, CI pipelines, and integration tests get 100% reproducible results without external API keys, while keeping OpenAI drop-in ready via environment variables.
- **Resilient Supervisor Pattern (`orchestrator.ts`):** Implemented explicit state-transition validation (`canTransitionWorkflowStatus`), per-agent retry caps (2 retries), a global `maxSteps` termination guard, full attempt-level `agent_traces` persistence, and a fail-safe fallback to `REFER_FOR_MANUAL_REVIEW` rather than failing open or silently crashing.
- **Auditability in the UI:** Surfaced both the AI recommendation and executed action side-by-side alongside full agent role/goal metadata, retry counts, structured findings, expandable Zod-validated JSON payloads, and the persistent `action_audit_log`.
