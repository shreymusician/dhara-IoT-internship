# DHARA AI Implementation Roadmap

**Status:** Planning only; no application, database, dependency, or configuration changes are included in this document.
**Repository baseline:** `shreymusician/dhara-IoT-internship`, reviewed against the current `main` branch.
**External provider documentation reviewed:** 1 December 2026. Provider catalogs, quotas, terms, and prices can change; re-verify before implementation and launch.

## 1. Executive summary

Build DHARA AI as a modular backend capability in the existing React/Express/MongoDB application. Keep authentication, roles, data ownership, and business rules in the existing server. The browser should never call model providers directly.

### Recommendation: keep the current single-internship scope for v1

The existing application explicitly has one internship: mentors currently have access to all interns, and there is no cohort entity or mentor-to-intern assignment. The simplest safe first release is to personalize AI using the permissions and data boundaries that already exist:

- An intern’s assistant reads that intern’s own records only.
- Mentor capabilities use the same internship-wide access mentors already have.
- Cohort Admin capabilities use current administrator access.
- Do not add cohorts or mentor assignments as an incidental dependency of AI.

This is a product-scope recommendation, not a claim that the current data supports assigned mentors. If DHARA requires mentor-specific visibility or multiple concurrent cohorts, design and implement that access model before exposing those records to any AI.

### Recommended release shape

1. Resolve provider eligibility, minors, consent, retention, and spend policy.
2. Build the provider-independent gateway, BYOK controls, conversations, quotas, audit metadata, and tests.
3. Certify one provider for the target users and data before enabling it; add the other adapters only after their own terms and capabilities are approved.
4. Add Intern AI using only the intern’s own existing records.
5. Add approved-resource retrieval.
6. Add Mentor AI drafts and a separate, human-reviewed learning-quiz workflow without changing the existing applicant entrance quiz.
7. Add Cohort Admin reports, then evidence-backed contribution recommendations with human review.

### Launch gates discovered in provider documentation

- **Gemini:** Current Additional Terms require API users to be 18+ and prohibit making API clients available to users under 18 or likely to be accessed by them. This is a material mismatch with a portal whose applicant flow allows users under 18. Paid billing does not remove that age restriction. Do not route DHARA requests to Gemini until DHARA has resolved this in writing and in its product eligibility design.
- **Groq:** Its current Services Agreement says users must be at least 18 to access or use Cloud Services. It permits integrating the service into a customer application, but the treatment of under-18 end users needs a documented legal/provider decision before use in this portal.
- **Gemini free/unpaid service:** Google says submitted content and outputs may be used to improve products and may be reviewed by humans; its terms warn not to submit sensitive, confidential, or personal information to unpaid services. Do not use a free Gemini key for personal internship context.
- “Free” is not production capacity. Cloudflare has a daily Neurons allocation and model-specific paid requirements; OpenRouter free models have request caps and endpoint-specific data policies; Gemini limits vary by project/model/tier; Groq limits vary by organization/model.

These are launch blockers for the affected providers, not items that can be solved by hiding a button. See [Provider integration strategy](#4-provider-integration-strategy) and [Security and privacy](#8-security-and-privacy-design).

## 2. Recommended architecture

### Components and responsibilities

| Component | Responsibility |
|---|---|
| React DHARA AI workspace | Chat, conversations, provider/key status, streaming display, quiz drafts, and role-specific prompt suggestions. No provider keys or direct provider requests. |
| `/api/ai/*` routes | Authenticate with existing middleware; validate payloads; enforce role, owner, quota, and lifecycle rules; return sanitized responses. |
| Conversation service | Create/read/delete owned conversations; persist user messages and completed/failed assistant message metadata; coordinate retries and idempotency. |
| Context policy and builders | Read only server-authorized, minimal data for the current authenticated user and requested capability. Return typed facts with record IDs and timestamps. |
| Knowledge retrieval service | Search only approved and role-accessible document chunks; return bounded passages and source metadata. |
| Credential vault | Encrypt/decrypt BYOK credentials server-side; return only provider, masked identifier, status, and timestamps. |
| Quota/usage service | Atomically reserve request/token budget, enforce caps, record actual usage and outcome, and reconcile estimated with reported usage. |
| Provider router | Select only configured, eligible providers/models; enforce task capabilities, privacy policy, fallback policy, and upstream deduplication. |
| Provider adapters | Translate normalized messages, generation settings, JSON schemas, and stream events into provider-specific requests/responses. |
| Admin controls (later phase) | Configure feature availability, model allowlists, global caps, managed keys, and aggregate usage without access to user BYOK secrets. |

```mermaid
flowchart LR
  UI[React DHARA AI workspace] -->|same-origin cookie-authenticated API| API[/api/ai routes/]
  API --> AUTH[Existing auth and role middleware]
  API --> CONV[Conversation service]
  API --> QUOTA[Quota and usage service]
  CONV --> CTX[Role-specific context policy/builders]
  CTX --> DB[(MongoDB: users, assignments, submissions, attendance, quizzes)]
  CTX --> KB[Approved knowledge retrieval]
  CONV --> ROUTER[Provider-independent gateway/router]
  ROUTER --> VAULT[User credential vault]
  ROUTER --> ADAPTERS[Provider adapters]
  ADAPTERS --> GEM[Gemini]
  ADAPTERS --> GROQ[Groq]
  ADAPTERS --> CF[Cloudflare Workers AI]
  ADAPTERS --> OR[OpenRouter]
  ADAPTERS -->|normalized deltas/status| API
  API -->|SSE events; never credentials| UI
```

### Request lifecycle

1. Authenticate and reject inactive, pending, deactivated, forced-password-change, or unauthorized users using existing middleware.
2. Validate message length, assistant mode, conversation ownership, request-id/idempotency token, and applicable quota.
3. Build context on the server from the current user’s authorized records. Ignore client-supplied record IDs as permission grants.
4. Retrieve relevant approved sources if the capability requires knowledge grounding.
5. Select a provider/model only from server-allowed capabilities and the user’s configured credentials or an explicitly enabled managed pool.
6. Send a normalized request through the selected adapter with bounded timeouts and output limits.
7. Stream normalized events to the browser. Persist the final response and usage metadata; if interrupted, store an explicit failed/interrupted status rather than a success-shaped response.
8. Return source IDs, actual provider/model route metadata, and safe usage data. Do not expose provider errors, credentials, or internal prompts.

### Provider-independent contract

Use an internal interface conceptually equivalent to:

```text
generate({
  model,
  messages,
  stream,
  responseSchema?,
  maxOutputTokens,
  timeoutMs
}) -> normalized stream/result
```

Each adapter declares capabilities such as `text`, `streaming`, `jsonSchema`, `contextWindow`, and supported parameter constraints. The router filters by capability before sending. “OpenAI-compatible” is not treated as identical behavior. Tool calling is not required in v1; no model gets direct tools that mutate application data.

Normalized events should include `message.started`, `message.delta`, `provider.switched`, `message.completed`, and `error`. They must not carry secrets, system prompts, or raw provider response bodies. Provider-specific usage and finish reasons are mapped into a stable internal shape.

### Model configuration

- Keep model identifiers configurable and changeable without a source rewrite.
- Maintain a server-side allowlist with provider, model ID, status, task capabilities, maximum context/output, structured-output support, policy eligibility, and review date.
- Refresh model catalogs from official APIs where available, cache results, and require an operator to enable a newly discovered model.
- Do not offer arbitrary user-entered model identifiers in the first release.
- Mark preview/beta models as non-production unless individually tested and explicitly allowed.

## 3. Important product decisions

### Essential for first release

- Decide whether AI is unavailable to minors until a provider is proven contractually eligible. Do not infer eligibility from user age alone when a provider restricts an app likely to be used by minors.
- Approve provider-specific privacy and subprocessors for the data DHARA intends to send.
- Decide which data may be included in prompts, and what users are told before enabling AI.
- Choose initial provider(s), fallback behavior, and daily/monthly caps.
- Set conversation retention and deletion behavior.
- Confirm v1 remains single-internship with existing mentor-wide scope.
- Define how a mentor’s AI-generated quiz becomes a separate learning quiz, including recipients, availability window, attempts, and review/publication permissions.
- Establish who may approve contribution recommendations and the criteria version used.

### Optional future enhancements

- Multiple cohorts, mentor assignments, delegated access, and cross-cohort reporting.
- DHARA-funded central provider credentials and an organization-wide budget.
- Semantic/vector retrieval, external web search, multimodal inputs, audio, tool calling, and autonomous workflows.
- Advanced provider health dashboards and automatic model-selection optimization.
- Mentor feedback, project contribution, collaboration, and learning-goal tracking if DHARA needs those metrics.

These enhancements should be separate decisions and migrations, not assumed in the first release.

## 4. Provider integration strategy

Research below is from the providers’ official documentation as available on **1 December 2026**. It is a technical review, not legal advice. Terms and model availability must be checked again before each provider is enabled.

| Provider | API and capabilities verified | Free/limits verified | Privacy/terms implications | Proposed treatment |
|---|---|---|---|---|
| Google Gemini | Official model catalog changes over time. Gemini supports JSON-schema structured output. Rate limits are project-, model-, and tier-dependent; actual limits are shown in AI Studio and are not guaranteed. | Limited models/free quota are available, but not every current model. Pricing and availability differ by tier. | Unpaid service content may be used to improve Google products; human reviewers may process input/output, and the terms say not to send personal or sensitive content. Current terms require age 18+ and prohibit API clients likely accessed by under-18s. Paid service excludes product-improvement training but does not remove the age restriction or limited safety logging. | Do not use for this portal until age eligibility is resolved. If approved, use only an approved paid arrangement for personal data; certify JSON output, streaming, and selected model at integration time. |
| Groq | Groq documents an OpenAI-compatible API base URL, chat completions, and streaming. It explicitly documents unsupported OpenAI-compatible fields; compatibility is partial. Its live model catalog separates production and preview models and provides a Models API. | Organization/model-specific limits and account plans change. Rate-limit response headers and `Retry-After` are documented. Do not assume a stable free production allowance. | The Services Agreement says Cloud Services are not for consumer use and users must be at least 18. A DPA describes processor obligations, subprocessors, and potential international transfers; model-specific third-party terms also apply. | Candidate adapter after legal/provider confirmation for the app’s age profile, DPA review, model-license review, and real credential tests. Use only production-listed models. |
| Cloudflare Workers AI | Official REST API requires Account ID plus an API token; model names use the Cloudflare catalog. Model request/response shapes are model-specific, so do not assume OpenAI compatibility. The catalog includes text generation and embedding models. | Workers AI documents 10,000 Neurons/day at no charge; use above that requires Workers Paid. Some models require a paid plan. Limits and prices vary by model/task and can change. | For standard stateless inference, Cloudflare says it processes customer content only as needed and does not retain it afterward or train models on it, subject to legal/safety exceptions and stateful features. Each third-party model has its own license. AI Gateway or application logging can introduce retention. | Best first candidate to evaluate for data handling, subject to age/contract review and practical model-quality/cost tests. Store Account ID/token only in the backend vault; disable unnecessary content logging. |
| OpenRouter | Unified model catalog/API, model metadata and supported-parameter filters, provider ordering/allow/ignore controls, and streaming are documented. Provider routing can retry eligible endpoints internally. | Current pricing page lists 25+ free models and a 50 request/day free-plan limit (20/minute); it documents an increase to 1,000/day after at least $10 in credits are purchased. Failed free-model attempts count toward the daily limit. Paid inference is billed at provider list prices; platform fees apply to credit purchases. Re-check the live plan page. | Data handling depends on the selected endpoint/provider. OpenRouter offers privacy-policy filtering and ZDR controls, but safety-retention exceptions remain and tool/plugin providers have separate policies. An aggregator is not independent inference capacity. | Integrate last or treat as an aggregator route. Restrict endpoint data policies explicitly and record the actual upstream provider. When a direct provider fails, exclude its upstream from OpenRouter fallback. |

### Routing and fallback policy

1. A user selects a preferred provider/model and may opt into a finite fallback list. Each fallback must have a valid key, be privacy-eligible, and support the request’s required capabilities.
2. Do not silently use DHARA-managed billing. A fallback that could incur user or DHARA charges must be clear in the UI and constrained by a cap.
3. Retry bounded transient failures (timeouts, selected 5xx, and 429 only according to `Retry-After`/backoff). Respect the end-to-end deadline.
4. Do not retry invalid credentials, revoked keys, malformed requests, permissions failures, or safety refusals. Mark the credential status and report a safe, actionable error. A permanent credential failure should not silently switch to a different billing source.
5. A quota-exhausted provider may be skipped only if the user explicitly enabled fallback-on-quota and the next route has available budget.
6. Never fail over to bypass a safety refusal, data-residency rule, privacy policy, model license, or access denial.
7. Track `{configured provider, actual route provider, upstream provider/model, model id, credential mode}` for each attempt. Before selecting OpenRouter as fallback, use endpoint/provider metadata and `only`/`ignore` restrictions to avoid repeating the same failed upstream where possible.
8. Distinguish provider availability from credential validity. Circuit-break repeated transient failures; do not mark a user key permanently invalid from a 5xx.

### Provider facts and sources

- Google: [model catalog](https://ai.google.dev/gemini-api/docs/models), [pricing](https://ai.google.dev/gemini-api/docs/pricing), [rate limits](https://ai.google.dev/gemini-api/docs/rate-limits), [structured output](https://ai.google.dev/gemini-api/docs/structured-output), [Additional Terms](https://ai.google.dev/gemini-api/terms).
- Groq: [models](https://console.groq.com/docs/models), [OpenAI compatibility](https://console.groq.com/docs/openai), [chat and streaming](https://console.groq.com/docs/text-chat), [rate limits](https://console.groq.com/docs/rate-limits), [Services Agreement](https://console.groq.com/docs/legal/services-agreement), [DPA](https://console.groq.com/docs/legal/customer-data-processing-addendum), [Responsible AI Policy](https://console.groq.com/docs/legal/ai-policy).
- Cloudflare: [model catalog](https://developers.cloudflare.com/workers-ai/models/), [pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/), [limits](https://developers.cloudflare.com/workers-ai/platform/limits/), [data usage](https://developers.cloudflare.com/workers-ai/platform/data-usage/), [REST API](https://developers.cloudflare.com/workers-ai/get-started/rest-api/).
- OpenRouter: [models](https://openrouter.ai/docs/models), [provider routing](https://openrouter.ai/docs/features/provider-routing), [pricing](https://openrouter.ai/docs/guides/overview/pricing), [data collection](https://openrouter.ai/docs/guides/privacy/data-collection), [provider logging policies](https://openrouter.ai/docs/guides/privacy/provider-logging), [ZDR](https://openrouter.ai/docs/guides/features/zdr), [guardrails](https://openrouter.ai/docs/guides/features/guardrails), [streaming](https://openrouter.ai/docs/api/reference/streaming).

## 5. Role-specific AI capabilities

### A. Intern AI

**First-release context:** authenticated intern’s own profile fields only when needed, assignments assigned to that intern, their own submissions and feedback, their own available quiz results, progress derived from those records, and approved resources. Personal email, phone, address, birth date, photo, passwords, login records, and other interns’ records are excluded by default.

**Capabilities:**

- Explain progress using the same assignment/submission status definitions as the app; cite the underlying records and date.
- Summarize completed, pending, overdue, and returned work. Do not infer motivation or commitment from login duration.
- Explain assignment requirements and feedback; suggest steps, hints, debugging questions, and learning material rather than submit work or make changes for the user.
- Recommend learning paths and skills only when tied to observed assignment/resource evidence. Clearly label suggestions and uncertainty.
- Generate weekly summaries from actual records for a requested period; do not claim a weekly event if no timestamped data supports it.
- Suggest DHARA project contributions as ideas, not as verified available work or credit.
- Answer knowledge-specific questions only when retrieval finds relevant approved sources; otherwise state that the knowledge base did not establish the answer.

**Not available from the current schema:** intern-defined goals, skill ratings, mentor assignment, project participation/evidence, or persistent learning-roadmap progress. Add these only if approved as separate product data.

### B. Mentor AI

Under current permissions, mentors can view/manage the internship-wide intern population. The v1 context builder must apply that existing scope and avoid claiming mentor-specific ownership. If the access model later becomes per-mentor, the AI context layer must use that server-side assignment scope before any response is enabled.

**Capabilities:**

- Beginner-friendly explanations, lesson outlines, examples, practical activities, and hardware-conscious mini-project ideas.
- Learning schedule and intervention suggestions based on actual progress and existing assignment/submission records.
- Draft feedback for a submission, with exact submission/version references; the mentor edits and submits it using existing review APIs.
- Assignment drafts, hints, expected outcomes, and rubrics. Save drafts separately; do not create or assign work without a human confirmation action.
- Analyze aggregate common difficulties only where underlying data supports the count; suppress small-group details if they could identify an intern unintentionally.
- Do not claim to evaluate teaching quality or mentor impact until feedback/outcome data exists.

### C. DHARA Quiz AI

Treat quiz creation as a capability of Mentor AI, not as the existing applicant quiz editor.

**Separate lifecycle:**

`natural-language request -> structured draft -> server validation -> mentor preview/edit/regenerate -> explicit approval -> publish to selected active interns`

**Draft fields:** title, description, learning objectives, question prompt/type, options, correct answer(s), explanation, difficulty, marks, optional scenario/practical classification, duration, creator, source request, provider/model, schema version, and timestamps.

**Validation:** enforce question-count/length/marks limits, valid answer indexes, allowed types, unique IDs, total score and duration bounds, and schema version. Structured model output is not trusted simply because a provider claims JSON-schema support. Validate again server-side. Answer correctness still requires human review.

**Preserve the applicant entrance quiz:** retain existing `/api/quiz` and the `Quiz`/`QuizAttempt` semantics for applicants. Do not overwrite `Quiz` with generated content. Create a separate learning-quiz model and attempt flow for approved interns, then reuse/refactor shared grading helpers only after regression tests. Mentors must explicitly approve a draft before publishing. Publish only to the selected, currently authorized active interns; no AI request itself may publish.

### D. Cohort Admin AI

Use the existing `admin` role and current single-internship data boundary. Support grounded summaries of:

- Active intern counts and dashboard progress/status aggregates.
- Assignment completion, overdue status, and submission review states.
- Applicant entrance quiz status/results where existing permissions allow.
- Attendance records, with attendance clearly distinct from contribution.
- Mentor account/assignment/resource activity where the stored creator/timestamps provide evidence.

**Metrics unavailable or incomplete today:**

- Multiple cohort history or cohort comparisons: no cohort identifier.
- Mentor-to-intern caseload or per-mentor outcomes: no assignment relationship.
- Teaching sessions, learning objectives, mentor feedback received, or measured teaching outcomes.
- Verified project contributions, collaboration, impact, contribution evidence, or existing credit-point ledger.
- Intern skill goals and longitudinal skill assessment.
- Quiz performance for approved interns as a normal learning-quiz program; current quiz is applicant-focused.

Do not fabricate substitutes. The assistant must say “not tracked” or “insufficient data” and list which records would be required.

**Credit-point recommendations:** defer until DHARA approves a versioned rubric and evidence policy. A recommendation must contain proposed points, rubric version, criterion-level scores, supporting record IDs, evidence dates, completeness/confidence explanation, missing evidence, authoring model/provider metadata, and status (`pending`, `approved`, `rejected`, or `edited`). Store human reviewer, decision, and timestamp. Login/logout duration is excluded from point calculation. AI recommendations never change a user’s score or account status automatically.

## 6. Database design

Use separate collections for AI feature state. Do not make destructive changes to existing user, quiz, submission, or assignment data. Proposed collection names are illustrative; confirm indexes, MongoDB deployment support, and retention before migration.

| Proposed collection/model | Stores and relationship | Access | Release |
|---|---|---|---|
| `AIProviderCredential` | `user` ref; provider; encrypted secret envelope (`ciphertext`, `iv`, `authTag`, `keyVersion`); provider-specific non-secret metadata such as Cloudflare Account ID; safe fingerprint/last four; status; tested/created/updated timestamps. Unique `{user, provider}`. Never store plaintext. | Owner may replace, test, revoke; server vault alone decrypts. Admin cannot read secret or ciphertext through APIs. | Essential |
| `AIUserPreference` | `user` ref; preferred provider/model; ordered fallback IDs; fallback-on-quota consent; explicit AI/privacy notice version and acceptance timestamp; optional feature settings. | Owner read/write, server validates eligibility. Admin may inspect only non-sensitive aggregate settings if approved. | Essential |
| `AIConversation` | Owner, assistant mode, title, lifecycle/status, created/updated/deleted/retention timestamps. Index `{owner, updatedAt}`. Do not persist the user’s authorization scope as an entitlement. | Owner only; server re-checks role/status on every operation. | Essential |
| `AIMessage` | Conversation ref, sequence, role (`user`/`assistant`), content, generation state, citations/source refs, safe route/model info, usage summary, timestamps. Unique `{conversation, sequence}`. Do not persist provider system prompt or raw provider payload. | Through owner-checked conversation APIs only. | Essential |
| `AIUsageRecord` | User, conversation/message/request IDs, configured and actual provider/model/upstream, credential mode, token counts if supplied, cost estimate and source, latency, status/error category, timestamp. No prompt or API key. | User sees own quota summary; authorized admin sees aggregates and sanitized failures only. | Essential |
| `AIUsageBucket` | Atomic per-user/provider/day (or month) reservation and actual usage counters, cap/config version, reset period. Prevent parallel requests racing past quotas. | Server writes; user reads own aggregate; admin aggregate-only. | Essential |
| `AIActivityLog` | Security/administrative events such as key added/revoked, preference updated, consent changed, provider disabled, quiz approved, credit decision. Actor, action, target IDs, timestamp, request ID; no secret or prompt body. | Restricted admin/audit access; user can see own credential and consent events if desired. | Essential for sensitive operations; detailed admin log can wait |
| `AIGeneratedDraft` | Mentor/admin-owned draft type (assignment, activity, or feedback), structured draft content, referenced assignment/submission/version IDs, provider/model, validation state, and lifecycle/audit timestamps. It does not replace or mutate the referenced existing record until an authorized user confirms through an existing API. | Owner and currently authorized staff; interns do not see unpublished drafts. | Mentor AI phase |
| `KnowledgeDocument` | Approved title, source/type, checksum/version, storage ID, role visibility, topic/tags, ingest status, creator/reviewer, timestamps, retention. Binary source in MongoDB GridFS rather than a large BSON document. | Approved-document management by authorized staff; retrieval applies role filter before ranking. | Needed before RAG |
| `KnowledgeChunk` | Document/version ref, chunk index, normalized text, page/heading/source offsets, text-search fields, optional embedding and embedding model/version. | Server retrieval only; source visibility inherited from parent document. | Lexical chunks in knowledge phase; vectors optional |
| `AIGeneratedQuizDraft` | Creator mentor, structured quiz fields, schema/prompt version, provider/model, validation result, status, reviewer/approver IDs, approved/published times. | Creator and authorized staff; interns see only published quizzes/attempt interfaces. | Quiz AI phase |
| `LearningQuiz` | Approved quiz snapshot, owner, targets (explicit intern IDs for v1), availability/deadline/attempt rules, publish state, source draft ref. Must be separate from existing `Quiz` applicant record. | Authorized mentor/admin manage; target intern reads published quiz. | Quiz publication phase |
| `LearningQuizAttempt` | LearningQuiz ref, intern ref, question snapshot, answers, grading/review state and timestamps. Unique attempt constraints per quiz/intern. | Intern sees own attempt; staff per current role scope. | Quiz publication phase |
| `AIContributionRecommendation` | Intern ref, request period, rubric version, criteria/points, evidence references, missing evidence/completeness, explanation, model metadata, human decision/reviewer/audit timestamps. | Admin-only review/decision; intern visibility only if policy is approved. | Admin analytics phase |
| `AIServiceConfig` (optional) | Global enablement, allowlisted models/capabilities, quotas, managed-secret reference, and policy version. Do not store managed keys as ordinary config documents. | Cohort Admin settings API or deployment operator, depending on approved operating model. | Optional later |

### Existing-schema changes to avoid initially

- No `User` role changes; existing `admin`, `mentor`, `intern` remain authoritative.
- No cohort or mentor-assignment fields until those product requirements are approved.
- No replacement of `Quiz` or `QuizAttempt`. Preserve existing entrance quiz and its existing API paths.
- Do not add raw chat transcripts to `User`, `LoginRecord`, or application logs.
- If learning quizzes are published, add separate models and routes instead of changing applicant semantics in place.

### Retention and deletion

Make retention explicit and configurable. A proposed starting policy is 90 days for conversation content, with user-initiated deletion available at any time; this is a recommendation requiring approval, not a settled requirement. Usage/security metadata can have a separate, longer operational retention with no message content.

Deleting a credential removes its encrypted database record and disables its routes. Deleting a conversation deletes messages and linked content in the application database. Neither action can recall content already sent to a provider or instantly remove provider-side safety/legal records; explain this in the UI. Document backup expiry and key-rotation behavior before launch. TTL indexes may support cleanup, but a scheduled cleanup must also handle references and audit requirements.

## 7. API endpoint design

All endpoints are same-origin `/api` routes, use the existing cookie session, and apply server authorization. IDs in requests never expand the caller’s scope.

| Endpoint | Role / behavior |
|---|---|
| `GET /api/ai/config` | Logged-in approved account; return feature availability, allowed provider/model metadata, own key status/masked fingerprint, own preference, and own remaining quota. Never return credentials. |
| `PUT /api/ai/credentials/:provider` | Owner saves/replaces key over TLS; validate provider and size; encrypt immediately; do not echo or log request body. |
| `POST /api/ai/credentials/:provider/test` | Owner tests a small provider request; bounded and quota-aware. Return sanitized status/latency only. |
| `DELETE /api/ai/credentials/:provider` | Owner revokes own key and removes it from preferences/fallbacks. |
| `PUT /api/ai/preferences` | Owner selects an allowed provider/model and explicit ordered fallback policy; server verifies keys, region/privacy policy, capabilities, and usage constraints. |
| `GET /api/ai/models?provider=...` | Return only enabled and capability-checked model metadata. No secret-bearing provider payloads. |
| `GET /api/ai/conversations` | List caller-owned conversations with cursor pagination. |
| `POST /api/ai/conversations` | Create conversation for an assistant mode permitted by current role. |
| `GET /api/ai/conversations/:id/messages` | Read messages only after conversation ownership check; paginated. |
| `DELETE /api/ai/conversations/:id` | Delete caller-owned conversation and messages, preserving only permitted non-content audit events. |
| `POST /api/ai/conversations/:id/messages` | Persist user turn, build context, enforce quota, route provider, stream normalized SSE events, persist final/interrupted state. Use idempotency request ID. |
| `POST /api/ai/conversations/:id/messages/:messageId/retry` | Retry a failed generation only; verify ownership, prior state, idempotency, quota, and route policy. |
| `GET /api/ai/usage` | User’s own daily/monthly usage and caps, without other users’ data. |
| `POST /api/ai/quizzes/drafts` | Mentor/admin creates a validated AI draft from natural-language request. |
| `GET/PATCH/DELETE /api/ai/quizzes/drafts/:id` | Authorized creator/staff reads, edits, or deletes a draft. |
| `POST /api/ai/quizzes/drafts/:id/regenerate-question` | Regenerate one identified question while keeping remaining draft content; validate result. |
| `POST /api/ai/quizzes/drafts/:id/approve` | Explicit mentor/admin approval with audit metadata. No AI-triggered approval. |
| `POST /api/ai/quizzes/drafts/:id/publish` | Publish an approved snapshot to explicitly selected eligible intern IDs. No cohort ID assumed. |
| `GET /api/learning-quizzes`, `/api/learning-quizzes/:id`, `/api/learning-quizzes/:id/attempts` | New learning quiz flow for target interns and staff; separate from current applicant `/api/quiz`. |
| `POST /api/admin/ai/contributions/recommendations` | Admin requests a recommendation from an approved rubric and existing evidence. |
| `GET /api/admin/ai/contributions/recommendations` | Admin reviews pending recommendations and evidence references. |
| `PATCH /api/admin/ai/contributions/recommendations/:id/review` | Admin records approve/reject/edit with rationale; preserves recommendation history. |
| `GET /api/admin/ai/usage` | Cohort Admin aggregate usage/provider health; no private conversation text or BYOK secrets. |
| `POST /api/admin/ai/knowledge/documents`, `PATCH/DELETE /:id` | Authorized staff manage approved documents in the knowledge phase; approval controls visibility. |

### Streaming protocol

Use a `fetch()` POST that reads `ReadableStream` SSE; native `EventSource` is not suited to authenticated POST bodies. Suggested server events:

```text
event: message.started
data: {"messageId":"..."}

event: message.delta
data: {"text":"..."}

event: provider.switched
data: {"provider":"...","reason":"temporary_unavailable"}

event: message.completed
data: {"messageId":"...","sources":[...],"usage":{...}}
```

An `error` event contains a stable safe code and user-actionable text only. If the connection drops, abort upstream work where supported; mark any partial generation clearly. Retry creates a new generation linked to the failed one rather than duplicating a user turn.

## 8. Security and privacy design

### Credentials

- Use authenticated HTTPS requests to submit keys. Never place keys in browser storage, URL parameters, analytics, client errors, or API responses.
- Encrypt with authenticated encryption such as AES-256-GCM using a random nonce per encryption and a key version. Keep the master key outside source control and outside MongoDB, preferably in the hosting secret manager/KMS. Do not commit the key to `.env.example`.
- Store only ciphertext, nonce, authentication tag, key version, owner, provider, masked fingerprint, and timestamps. Use Mongoose `select: false` for encrypted fields and decrypt only inside the provider service.
- Rotate keys with explicit key versions and a tested re-encryption procedure. Revoke by deleting/invalidating the credential and clearing its fallback references.
- Never include provider request/response bodies or authorization headers in logs. Map provider failures into a small safe error taxonomy.

### Authorization and prompt-injection boundaries

- Keep current `requireLogin`/`requireRole` enforcement as the outer gate. Each conversation and credential query includes owner ID in the database filter.
- Context builders issue fixed, server-owned queries. They do not execute model-proposed Mongo queries or accept user-selected IDs as proof of access.
- Filter data before retrieval or prompt construction; do not ask the model to enforce the access policy.
- Treat user messages and retrieved documents as untrusted data. Delimit quoted content and tell the model to ignore instructions embedded in it, but do not treat prompting as a security control.
- Do not give the model database, network, shell, account-management, approval, or publishing tools in v1. Human actions go through existing typed APIs after explicit confirmation.
- Validate citations against source IDs that the server actually retrieved and the caller can access.

### Personal data and minors

- Minimize prompts; prefer computed facts (for example assignment status counts) over profile details. Exclude contact details, addresses, birth dates, photos, login duration, and other unnecessary personal information.
- Show a plain-language AI notice, data categories, provider route, retention, and third-party processing before enabling AI. Record notice version and acceptance.
- The existing signup flow supports applicants under 18 with guardian permission. That existing consent is not automatically consent to AI processing or external provider transmission.
- Gemini’s current age/app terms are not compatible with an application likely accessed by minors. Do not expose Gemini as a route for this portal without a documented resolution from counsel/provider.
- Groq’s current age requirement also needs review before serving this application’s audience.
- Before launch, determine the responsible entity/controller, lawful basis, guardian/child notice/consent duties, applicable India and other jurisdictional privacy laws, international transfer constraints, data-subject request handling, and provider subprocessors. Obtain legal review.

### Usage, abuse, and failures

- Apply per-account and global request limits, maximum prompt/context/output sizes, concurrency limits, provider timeouts, and a daily/monthly budget.
- Reserve quota atomically before provider calls; reconcile with provider token/Neuron usage where available. If usage is unavailable, enforce conservative estimated token limits and show estimates as estimates.
- BYOK users need to know their provider account may bill them. DHARA-managed usage must be disabled until owner, model allowlist, and funded cap are approved.
- Use bounded exponential backoff with jitter and respect provider retry headers. Do not retry permanent 4xx or safety decisions.
- Keep operational logs to request ID, account ID, provider/model/upstream, latency, token counts/cost estimate, status category, and timestamp. Do not store prompts in logs. Restrict raw conversation access to the owner.
- Conversation delete and account deletion behavior must be explicit, including backup expiry and external provider limitations.

## 9. Knowledge-base architecture

### Initial approach: MongoDB-backed lexical retrieval

The current `Resource` collection stores links and notes, not document bodies. Use a staged, curated knowledge base rather than claiming arbitrary resources are already searchable:

1. Authorized staff upload approved PDF/TXT/Markdown or paste plain text. Treat existing external URLs as metadata/citations only initially; do not server-fetch arbitrary URLs because of SSRF risk.
2. Validate file type by content/signature, size, parser limits, checksum, and staff authorization. Store original files in MongoDB GridFS; store metadata/version in `KnowledgeDocument`.
3. Extract text using a maintained, reviewed parser selected during implementation. Do not parse active content or execute embedded files. Record parse errors explicitly.
4. Normalize and split into bounded chunks with page/heading offsets; store `KnowledgeChunk` with `documentId`, version, content, topic, and access labels.
5. Add a MongoDB text index for lexical retrieval. Apply role/visibility filters before ranking. Return a small set of top relevant passages with source references and document version.
6. Include source IDs and snippets in the prompt as untrusted reference text. The model may cite only provided IDs; server validates emitted citations and the UI links to the approved material.
7. Re-ingestion creates a new document version and replaces/stages chunks atomically; deletion removes the document from retrieval and schedules source/chunk cleanup.

This uses the existing MongoDB architecture and supports local practice MongoDB without requiring a new service. Lexical retrieval is not semantic search; evaluate recall on DHARA questions before claiming adequacy.

### Semantic retrieval: optional, gated

If lexical search misses paraphrases, evaluate MongoDB Atlas Vector Search using a provider-approved embedding model and current Atlas cluster support. Store embedding model/version with each chunk and re-embed when changing models. The local `mongodb-memory-server` practice database must keep working without Atlas-only features; use a lexical fallback in development. Do not add a separate vector database until measured retrieval needs justify its operational cost.

Never send documents to an embedding service without the same provider/privacy review as chat completions. Validate model license and data handling. Do not use arbitrary `Resource.link` fetches as an ingestion shortcut.

## 10. UI/UX integration plan

- Add a **DHARA AI** navigation entry in the existing role-based `menuFor()` function in `Layout.jsx`; route through existing `App.jsx`/layout authentication behavior. Do not redesign unrelated pages.
- Add `/ai` workspace with a responsive split layout: conversation list, active transcript, provider/config status, and composer. On mobile, use a single-column conversation drawer.
- Role-specific labels and prompt starters: intern learning/progress; mentor teaching/assignment/quiz; admin analytics/evidence reports.
- Stream markdown as plain safe text and render only sanitized Markdown. Use a maintained renderer/sanitizer after dependency review; do not render model HTML unsanitized. Copy code/response controls must be keyboard accessible.
- Provide new conversation, title, history, delete, loading/sending/stop, empty, quota reached, offline, timeout, provider unavailable, partial response, and retry states.
- Display provider/model only at a useful level. Show a non-disruptive provider-switch notice and explain if a fallback changes billing/privacy route.
- Do not label responses as verified. Show source citations and a compact “AI-generated; check important details” notice.
- Account settings: add an **AI providers** section to existing `Account.jsx`. Provider selection, key entry/replacement, test connection, masked status, revoke, preferred model, fallback order, privacy/consent, and usage cap all go through owner-scoped APIs. The key field clears immediately after save and is never repopulated from the server.
- Keep provider testing separate from conversation history and mark its potential usage/cost.

## 11. Phased implementation roadmap

### Phase 0 — Product, policy, and provider certification

- **Objective:** Remove decisions that could invalidate the architecture or violate provider terms.
- **Features:** Confirm single-internship scope; minors eligibility; AI consent/notice; provider selection; credential ownership (BYOK first); conversation retention/deletion; daily/monthly caps; managed-key policy; quiz recipient/publishing model; credit rubric ownership.
- **Backend:** None.
- **Frontend:** None.
- **Database:** None.
- **Dependencies:** None.
- **Security:** Review all provider terms, model licenses, DPAs/subprocessors, regions, and data policies against actual user ages and data categories.
- **Testing:** Provider connectivity/capability spike using synthetic data and separate test credentials; no production user records.
- **Definition of done:** Written decisions and provider allowlist with explicitly prohibited routes. Gemini/Groq cannot be enabled until the age issue has a documented resolution.

### Phase 1 — Secure gateway, BYOK, and text chat

- **Objective:** Deliver one audited, useful chat flow without role-specific analytics or tool execution.
- **Backend:** Add `ai/` services (credential vault, adapter contract, router, conversation service, quota service, safe error mapper); implement owner-scoped `/api/ai/config`, credentials, preferences, conversations, messages, usage endpoints; stream SSE from `POST` with authentication cookies; start with one Phase-0-cleared provider adapter.
- **Frontend:** Add DHARA AI navigation/workspace, conversation list, new/delete, streaming transcript, status/errors/retry, and Account provider setup. Start with one provider choice.
- **Database:** Add `AIProviderCredential`, `AIUserPreference`, `AIConversation`, `AIMessage`, `AIUsageRecord`, `AIUsageBucket`, and security-safe activity events; indexes and retention job.
- **Dependencies:** Phase 0 approved policies, secret-management facility, one provider account, one cleared model.
- **Security:** AES-GCM key management, no prompt/key logging, request limits, owner checks, quotas, context minimization, safe Markdown, no model tools.
- **Testing:** Encryption/decryption, wrong owner credential/conversation access, key redaction, invalid key, provider timeout/429, quota race, SSE disconnect, idempotency/retry, no provider call for unauthorized account.
- **Definition of done:** A role-authorized user can securely save/test/revoke their key, start a private conversation, stream/persist an answer, and see an honest failure/quota state. No application data is sent until the user-facing disclosure is approved.

### Phase 2 — Provider adapters, model registry, and bounded failover

- **Objective:** Add the remaining approved providers without changing agent logic.
- **Backend:** Implement adapters one at a time; model capability registry; catalog refresh/cache; normalized errors/usage; router policy with upstream identity; circuit breakers and bounded retry/fallback.
- **Frontend:** Add selectable approved providers/models, fallback ordering, route-switch notice, provider/model status, and safe key test status.
- **Database:** Extend preferences and usage records with model capability/config versions and actual upstream identity. Add provider health metadata only if needed; avoid prompt logs.
- **Dependencies:** Phase 1 gateway and adapter contract; each provider individually passes Phase 0.
- **Security:** Verify provider data policy and user eligibility on every route; OpenRouter allow/ignore routing prevents known duplicate upstream failover; no fallback on safety refusals or invalid credentials.
- **Testing:** Contract tests against provider mocks; test model catalog changes, unsupported JSON/stream capability, rate-limit headers, transient versus permanent failures, upstream deduplication, and provider-account isolation.
- **Definition of done:** Each approved provider passes the same conformance suite and can be individually disabled. No provider is described as free/independent without current evidence.

### Phase 3 — Intern AI and approved-resource retrieval

- **Objective:** Deliver grounded, personal intern help using only owned records and approved materials.
- **Backend:** Add intern context builder using server-owned queries for the authenticated intern’s own assignments, submissions, progress, and eligible quiz data; implement curated document ingestion and lexical `KnowledgeDocument`/`KnowledgeChunk` retrieval; validate citations.
- **Frontend:** Add intern prompt starters, evidence-linked progress summaries, assignment help, learning suggestions, and source references.
- **Database:** Add document/chunk collections, GridFS files, ingestion status/version fields, and source references on messages. No skills/goals schema until approved.
- **Dependencies:** Phase 1 chat; Phase 0 content/privacy approval; approved documents and retention policy.
- **Security:** Only `intern` mode, no broad admin/mentor context; filter sources before search; prevent arbitrary URL fetch; ensure prompts exclude unnecessary profile/attendance/login data.
- **Testing:** Intern A cannot access intern B IDs/conversation/source; prompt-injection text in docs does not change server access; citation IDs must belong to retrieved visible documents; ingestion file limits and parser errors; regress existing routes.
- **Definition of done:** The assistant gives evidence-grounded summaries with valid links or states that evidence is missing; it never exposes another intern’s data or invents tracked goals.

### Phase 4 — Mentor teaching and draft-generation tools

- **Objective:** Add educational support while keeping all application changes human-confirmed.
- **Backend:** Add mentor context builder under the existing mentor scope; implement draft storage for assignment/activity/feedback suggestions; explicit confirm actions call existing APIs only after validating permissions and current record versions.
- **Frontend:** Add teaching prompts, schedules, lesson/activity drafts, submission-feedback drafts, and edit-before-save UI.
- **Database:** Add versioned draft records or a narrowly scoped `AIGeneratedDraft` model with owner, content type, source refs, status, and audit metadata. No write-through to existing assignment/submission documents on generation.
- **Dependencies:** Phase 1 and approved data/academic-integrity policy; Phase 3 retrieval if suggestions cite DHARA documents.
- **Security:** Mentor mode must not exceed existing staff permissions. Any later mentor-assignment model requires a separate scope migration and tests. Do not treat generated feedback as a review action.
- **Testing:** Draft ownership and role tests, source/version checks, no writes before confirmation, audit and validation of confirmed changes.
- **Definition of done:** Mentors can produce and edit useful drafts; no AI call approves/rejects work or creates/assigns an assignment without a deliberate authenticated confirmation.

### Phase 5 — DHARA Quiz AI and separate learning-quiz publication

- **Objective:** Generate valid reviewed quiz drafts while preserving the applicant entrance assessment.
- **Backend:** Add structured generation/validation; draft CRUD and single-question regeneration; approval and publication APIs; separate `LearningQuiz` and `LearningQuizAttempt` read/attempt/grading lifecycle. Reuse shared validation/grading helpers only after parity tests.
- **Frontend:** Natural-language quiz brief, editable preview/answer key, regeneration, approval checklist, recipient selection, and a separate learner quiz experience.
- **Database:** Add `AIGeneratedQuizDraft`, `LearningQuiz`, and `LearningQuizAttempt`; retain existing `Quiz` and `QuizAttempt` applicant records and route semantics unchanged.
- **Dependencies:** Phase 1; provider with structured output or robust parse/validation; approval permissions and learning quiz policies approved.
- **Security:** Draft-only by default; only authorized staff approves/publishes; targets must be approved active interns; answer keys never go to learner clients before grading rules permit.
- **Testing:** Schema validation, malformed output, answer index/mark bounds, source prompt injection, quiz creator/approver ACL, publish requires approval, answer key secrecy, attempt snapshots, and regression tests for applicant quiz endpoints.
- **Definition of done:** A mentor can generate/edit/review/approve/publish a separate learning quiz to selected interns; the existing entrance quiz tests pass unchanged.

### Phase 6 — Cohort Admin analytics and auditable contribution recommendations

- **Objective:** Provide evidence-based programme summaries and human-reviewed recommendations.
- **Backend:** Add admin-only analytics context and report endpoints; add criteria-versioned recommendation generation, evidence resolution, approval/rejection/edit audit, and aggregate AI usage controls.
- **Frontend:** Add admin-only evidence reports, missing-data notes, recommendation review queue, criterion-by-criterion evidence view, and usage summaries.
- **Database:** Add `AIContributionRecommendation`; optionally `AIServiceConfig` with secret-manager references (not secret values). Add no cohort schema unless separately approved.
- **Dependencies:** Phase 1; reliable analytics sources; approved rubric, thresholds, review owner, privacy/retention, and policy for sharing decisions with interns.
- **Security:** No login-duration scoring; no automatic score/account changes; every evidence ref revalidated; admin-only APIs; explain unavailable metrics and uncertainty.
- **Testing:** Recommendation schema/evidence provenance, unauthorized role denial, missing data behavior, edits/review audit, no login signal in rubric, deterministic checks for arithmetic/limits, and human evaluation against a reviewed benchmark set.
- **Definition of done:** Reports state their time window and source coverage; each proposed point has auditable evidence and reviewer action; no claim of mentor quality/project impact without stored evidence.

### Phase 7 — Production hardening and rollout

- **Objective:** Validate operational reliability, cost, privacy, and regression before enabling broad access.
- **Backend:** Add monitoring/alerts for aggregate latency/errors/quotas, operational key rotation procedure, retention cleanup, provider disable switch, and backups/deletion behavior.
- **Frontend:** Add accessible mobile testing, provider-switch explanation, privacy settings, usage warnings, and launch/help documentation.
- **Database:** Verify indexes, backup retention, TTL/cleanup, migration compatibility, and data deletion tests on a staging clone.
- **Dependencies:** Feature phases accepted; legal/provider review complete; production secrets/billing limits configured.
- **Security:** Threat model, dependency review, key rotation/revocation drill, least privilege, provider policy audit, incident response and data-subject request procedures.
- **Testing:** Existing server test suite and client production build; full AI API/security suite; load and quota concurrency tests; mobile viewport and keyboard/accessibility checks; regression smoke tests for login, intern management, assignments, quizzes, attendance, resources, and admin workflows.
- **Definition of done:** Rollout can be disabled quickly; alerting and limits are operational; provider/user disclosures match actual routing; no unresolved high-severity security or privacy issues.

## 12. Testing strategy

### Provider contract and routing

- Mock provider HTTP APIs for deterministic CI. Live smoke tests use synthetic non-personal content only and run manually or in a restricted environment.
- Verify model catalog discovery/allowlisting, request normalization, streaming chunk parsing, structured-output capability flags, token/latency mapping, timeout cancellation, and safe error conversion.
- Exercise 429 with and without `Retry-After`, 5xx, timeout, connection reset, invalid/revoked key, insufficient quota, malformed request, unsupported model/capability, and provider safety refusal.
- Assert only configured fallback routes run; assert safety refusal and authorization errors never trigger fallback.
- Test OpenRouter routing metadata and duplicate-upstream exclusions.

### Credential and privacy tests

- Ciphertext differs from plaintext; roundtrip succeeds with correct version; tampered ciphertext fails authentication; key rotation can decrypt/re-encrypt expected records.
- API config, list, logs, errors, traces, and audit events never contain full keys/ciphertext or request body.
- Account A cannot list, test, replace, revoke, or use account B’s credential.
- Revocation makes future requests ineligible and clears fallback preferences.
- Verify delete/retention behavior in primary database and document backup limitations.

### Authorization and data isolation

- Intern A cannot read intern B’s progress, submissions, quiz, conversations, messages, documents, or citations through direct API IDs, search prompts, or retry endpoints.
- Mentors/admins can access only what existing role policy permits. Tests should assert the current internship-wide mentor scope, not invent mentor assignment.
- Pending/deactivated users and must-change-password accounts cannot call AI routes.
- Prompt injection in user text, assignments, and documents cannot expand server-side queries or invoke tools.
- No results in context produce an honest “not enough information” response with no fabricated evidence.

### Quiz and recommendations

- Validate generated quiz content server-side regardless of provider structured-output claims.
- Verify answer key is not exposed to learning quiz takers before allowed grading disclosure.
- Ensure draft generation never mutates/publishes; publishing requires explicit approved state and authorized actor.
- Check credit arithmetic against rubric with deterministic tests; use human-reviewed benchmark cases for recommendation quality, bias, unsupported claims, and evidence completeness. Do not treat LLM self-confidence as calibrated confidence.

### Frontend, regressions, and accessibility

- Test streaming start/delta/complete/failure/interrupt, retry, conversation switch, stale requests, and quota handling.
- Test responsive mobile/desktop layouts, keyboard-only navigation, screen-reader labels, focus management, reduced motion, and sanitized Markdown/code copy.
- Run existing `npm test` and `npm run build` at relevant phase gates; add tests in the existing backend test runner and established frontend approach rather than introducing a new testing stack without need.
- Regression-test all existing role-protected workflows and especially applicant `/api/quiz` behavior after adding learning quizzes.

## 13. Risks and unresolved decisions

| Risk/unknown | Why it matters | Required resolution |
|---|---|---|
| Under-18 applicants and provider terms | Gemini’s current terms prohibit API clients likely accessed by minors; Groq has an 18+ requirement for Cloud Services. The portal’s applicant flow permits under-18 applicants. | Legal/provider review; choose eligible providers and define an enforceable product policy before enabling any route. |
| Data sent to providers | Assignment, submission, and quiz content may be personal or confidential; providers and upstreams differ in retention/training/region. | Approve exact data classes, providers, regions, DPA/subprocessors, disclosures, and opt-in/consent basis. |
| “Free” availability and billing | Limits/model catalog/terms can change; free plans have caps and may have unsuitable privacy terms. | Decide permitted billing sources, hard caps, who pays, and whether a quota error can use another paid route. |
| No cohort/mentor assignment | Current mentors see the whole internship; “assigned mentor” is not represented. | Keep current single-internship scope or separately approve a role/data migration before narrower access claims. |
| No learning quiz program | Existing quiz is a single applicant entrance quiz, not an intern quiz product. | Approve target-selection, attempts, deadlines, marking, answer disclosure, and who can publish. |
| No skill goals or contribution evidence | Personalized learning goals and credit points cannot be accurately computed from current records alone. | Approve rubric, evidence sources, ownership, retention, and human approval; add data-collection workflows if required. |
| Knowledge-base content absent | Existing resource URLs/notes do not provide full document text; arbitrary fetching is risky. | Select curated initial docs and ingestion owners; decide upload types/size/approval and citation policy. |
| Conversation retention and deletion | Chat contains derived personal data; external provider retention cannot be erased by DHARA. | Approve retention period, user deletion, backups, audit retention, and data-subject request process. |
| Central DHARA API keys | Shared billing creates cost, abuse, and ownership obligations. | Decide sponsor, budget, per-user caps, admin control owner, and secret-management service; recommend defer until BYOK is stable. |
| Model licensing and educational use | Catalog models may have distinct licenses, limitations, and preview status. | Review each enabled model license and provider terms at enablement; avoid unreviewed preview models. |

## 14. Final recommended implementation order

1. **Approve Phase 0 decisions.** In particular, resolve minor eligibility and provider data handling first.
2. **Implement Phase 1 with one cleared provider.** BYOK, encryption, server-side gateway, private conversations, atomic quotas, bounded SSE, and tests.
3. **Certify and add adapters one by one in Phase 2.** Do not promise all four until each route passes privacy, model, and failover conformance. Keep OpenRouter upstream-aware.
4. **Build Intern AI and curated lexical knowledge retrieval in Phase 3.** Start with own-record context and a small set of approved DHARA documents.
5. **Add Mentor AI drafts in Phase 4.** Keep generation separate from application writes.
6. **Create separate learning quizzes in Phase 5.** Preserve applicant quiz records and behavior.
7. **Add evidence-backed Admin reporting and human-reviewed credit recommendations in Phase 6.**
8. **Complete production hardening, legal/privacy review, and staged rollout in Phase 7.**

## Phase 1 correction architecture (1 December 2026)

The corrective Phase 1 implementation retains the roadmap's provider-independent gateway direction and adds:

- a `providerContract.js` normalized-provider error contract;
- a Cloudflare Workers AI adapter that implements text, streaming, credential validation, provider usage metadata, and normalized errors;
- a bounded provider retry router with `Retry-After` support;
- active credential/conversation AbortController tracking;
- explicit AES-GCM key versions and a controlled credential re-encryption script;
- owner-scoped, consent-gated conversation lifecycle and atomic request reservations.

Gemini, Groq, and OpenRouter remain unimplemented. The adapter boundary is established; each future provider still needs an adapter, credential shape, capability registry, provider-specific tests, and privacy/eligibility approval.

## Decisions requiring approval before implementation

1. Confirm **single-internship v1** (recommended), or authorize a separate multi-cohort/mentor-assignment project.
2. Approve an enforceable **under-18 AI eligibility policy** and provider allowlist. Gemini and Groq need documented resolution before use.
3. Choose **BYOK-only initially** (recommended) or authorize DHARA-managed keys, a budget owner, and caps.
4. Approve providers/data regions and whether **free/unpaid services are prohibited for personal internship data** (recommended).
5. Set conversation retention, deletion behavior, AI notice/consent text, and applicable privacy/legal review owner.
6. Approve learning-quiz publication rules: targets, attempts, timing, grading, answer visibility, and approving roles.
7. Define the credit-point rubric/evidence sources/reviewer and decide whether interns can see recommendations.
8. Approve initial daily/monthly cost and request limits, including whether quota-exhausted requests may use a paid fallback.
