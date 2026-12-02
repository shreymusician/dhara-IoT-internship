# DHARA AI - Phase 1 Security Review and Readiness Audit

Date: 1 December 2026

Scope: complete implementation diff, AI models/routes/utilities/UI, environment templates, and the 32-test server suite plus the frontend production build.

## Executive conclusions

1. **Is Phase 1 technically sound?** Not yet. The backend authentication and encrypted credential design are a useful Phase 1 foundation, but the implementation has significant correctness and readiness gaps, including a broken consent handler in the React UI and absent real streaming, provider retry/error, cancellation, and test coverage.
2. **Is it safe to enable in a development environment?** Only with restrictions. It must remain disabled until the consent UI defect is fixed and a local-only review/approval issue is resolved. No real intern or mentor data should be sent to Cloudflare.
3. **Is it ready for production?** No.
4. **Before Phase 2:** fix the High findings, add the missing AI security tests, replace the Cloudflare-only inline implementation with an adapter contract, and complete deployment/configuration documentation.
5. **Before enabling AI for real interns and mentors:** resolve provider eligibility/privacy/legal review, under-18 policy, consent text, encryption key operations, credential/test quota behavior, retention/deletion, provider safeguards, and production model/provider certification.

## 1. Complete change inventory

### Modified files

| File | Purpose |
|---|---|
| [server/src/app.js](server/src/app.js:22) | Imports and mounts the new `/api/ai` router. |
| [server/src/config.js](server/src/config.js:32) | Adds five AI environment settings: enablement, encryption key, Cloudflare account ID, model, and daily limit. |
| [client/src/App.jsx](client/src/App.jsx:77) | Registers the `/ai` page for approved authenticated users. |
| [client/src/components/Layout.jsx](client/src/components/Layout.jsx:17) | Adds DHARA AI to the intern and staff navigation. |
| [client/src/pages/Account.jsx](client/src/pages/Account.jsx:12) | Adds Cloudflare credential save, test, revoke, and masked status UI. |
| [client/src/styles.css](client/src/styles.css:97) | Adds workspace and mobile styles for the AI page. |
| [server/test/api.test.js](server/test/api.test.js:477) | Adds one AI config/credential lifecycle test. |
| [.gitignore](.gitignore:1) | Existing ignore rules, but no AI local-key rule. |
| [server/.env.example](server/.env.example:1) | Existing environment template; it was not updated with any AI variables. |

### New files

| File | Purpose |
|---|---|
| [client/src/pages/AI.jsx](client/src/pages/AI.jsx:23) | Chat/conversation UI, consent display, provider status, and send behavior. |
| [server/src/routes/ai.js](server/src/routes/ai.js:1) | Owner-scoped AI API endpoints, Cloudflare request integration, quota reservation, and SSE protocol. |
| [server/src/utils/aiVault.js](server/src/utils/aiVault.js:1) | AES-256-GCM encryption/decryption and local-development key generation. |
| [server/src/models/AIProviderCredential.js](server/src/models/AIProviderCredential.js:1) | Stores user/provider credential envelope, account ID, fingerprint, status, and timestamps. |
| [server/src/models/AIUserPreference.js](server/src/models/AIUserPreference.js:1) | Stores provider/model selection and notice acceptance. |
| [server/src/models/AIConversation.js](server/src/models/AIConversation.js:1) | Stores private conversation ownership and lifecycle metadata. |
| [server/src/models/AIMessage.js](server/src/models/AIMessage.js:1) | Stores sequenced user/assistant messages and provider/model metadata. |
| [server/src/models/AIUsageBucket.js](server/src/models/AIUsageBucket.js:1) | Stores per-user/provider/day reserved-request counts. |

The implementation also created `server/.ai-local-key` in the working tree. It is an untracked local master-key file and is not ignored by `.gitignore`.

### New API endpoints

| Endpoint | Behavior |
|---|---|
| `GET /api/ai/config` | Feature state, allowed Cloudflare model, credential status, preference, notice state, and daily usage. |
| `PUT /api/ai/credentials/cloudflare` | Encrypt and replace the authenticated user's Cloudflare token and account ID. |
| `POST /api/ai/credentials/cloudflare/test` | Test the credential with a synthetic Cloudflare request. |
| `DELETE /api/ai/credentials/cloudflare` | Delete the user's credential and remove provider/model preference fields. |
| `PUT /api/ai/preferences` | Accept the notice and set the allowed provider/model. |
| `GET /api/ai/models` | Return the configured Cloudflare model. |
| `GET /api/ai/conversations` | List at most 50 active conversations owned by the caller. |
| `POST /api/ai/conversations` | Create an owner-scoped conversation. |
| `GET /api/ai/conversations/:id/messages` | Read at most 50 messages from an owned conversation. |
| `DELETE /api/ai/conversations/:id` | Delete an owned conversation and its messages. |
| `POST /api/ai/conversations/:id/messages` | Validate, reserve quota, persist a turn, call Cloudflare, persist an answer/failure, and emit POST/SSE events. |
| `GET /api/ai/usage` | Return the caller's own daily reservation count and limit. |

All AI endpoints pass through `requireLogin` and `requireRole('admin', 'mentor', 'intern')` in [server/src/routes/ai.js](server/src/routes/ai.js:13).

### Database changes

No existing collection was modified. Mongoose will create the five new AI collections automatically; no migration script or explicit index migration is needed for an empty/new database, but a deployed database should still verify and back up indexes/collections. The implementation adds:

- unique `{ user, provider }` credential index;
- unique `{ conversation, sequence }` message index;
- owner/update-time conversation index;
- unique `{ user, provider, day }` usage index;
- unique user preference key.

### New dependencies

No package dependency was added. The implementation uses Node built-in `crypto`, `fetch`, and `AbortSignal.timeout`, plus the existing Mongoose/Express stack.

### Environment variables introduced

| Variable | Default | Purpose |
|---|---|---|
| `AI_ENABLED` | false | Enables AI chat and credential testing. |
| `AI_ENCRYPTION_KEY` | none | 32-byte key as 64 hex characters or 32-byte Base64. |
| `CLOUDFLARE_ACCOUNT_ID` | none | Cloudflare account for Workers AI requests; may also be supplied per user. |
| `CLOUDFLARE_MODEL` | `@cf/meta/llama-3.1-8b-instruct-fast` | Only configured model exposed to users. |
| `AI_DAILY_LIMIT` | 20 | Reservations allowed per user/provider/day. |

## 2. Security audit findings

### Critical

- **Passed: no plaintext credentials are returned.** The credential API exposes only provider, masked account ID, SHA-256-derived fingerprint, status, and test time in [server/src/routes/ai.js](server/src/routes/ai.js:17). The ciphertext/IV/auth-tag fields use `select: false` in [server/src/models/AIProviderCredential.js](server/src/models/AIProviderCredential.js:7).
- **Passed: AES-256-GCM is used.** Encryption uses a random 12-byte IV and authentication tag in [server/src/utils/aiVault.js](server/src/utils/aiVault.js:27). This authenticates ciphertext, IV, and key-derived state at decryption.
- **Passed: credential filters are owner-scoped.** Credential save, test, deletion, and preference operations include `req.user._id`. Conversation list/read/delete/message operations include `owner: req.user._id`.
- **Passed: every AI route has authentication and approved-role middleware.** The router-level middleware is in [server/src/routes/ai.js](server/src/routes/ai.js:12).
- **Passed: prompt content does not get database or tool authority.** The provider receives no tools and no server-issued data-access interface. The system prompt forbids account/assignment/quiz/publication actions, and conversation access is enforced by server queries.

No Critical implementation vulnerability was confirmed in the implementation diff.

### High

#### H1 - Broken consent handler

**The notice consent button references a function that is not in component scope.** `acceptNotice` is declared inside `send()` at [client/src/pages/AI.jsx](client/src/pages/AI.jsx:77), but is referenced by the JSX button at [client/src/pages/AI.jsx](client/src/pages/AI.jsx:137). It is therefore an undefined identifier at render scope. The production build does not catch this JavaScript runtime reference bug.

Impact: when AI is enabled, users can see the consent UI but cannot activate it through the intended handler.

#### H2 - Local AI master-key file is unignored and may be accidentally committed

Local development generates `server/.ai-local-key` in [server/src/utils/aiVault.js](server/src/utils/aiVault.js:16), but [.gitignore](.gitignore:1) has no `server/.ai-local-key` entry. The working tree now contains this untracked key. Because it is a plaintext master key, it must never be committed or reused after exposure.

Impact: secret leakage and encrypted credential loss if the key is changed or lost.

#### H3 - Replacement/deletion validity is not enforced consistently

Saving a replacement credential resets status to `untested`, but chat does not require `status === 'valid'`; the next chat call can use the replacement immediately in [server/src/routes/ai.js](server/src/routes/ai.js:253). Deleting a credential removes it and preference provider/model fields in [server/src/routes/ai.js](server/src/routes/ai.js:154), but already in-flight requests are not explicitly cancelled or invalidated.

Impact: replacement is not a tested, atomic credential transition, and revoked credentials may still be used by an already-running request.

#### H4 - SSE implementation is not real provider streaming and has weak cancellation behavior

Cloudflare is called with `stream: false` and a 30-second provider timeout in [server/src/routes/ai.js](server/src/routes/ai.js:39). The browser waits for `response.text()` in [client/src/pages/AI.jsx](client/src/pages/AI.jsx:68), so provider output is delivered only after the provider completes. The server also has no `res.on('close')`/abort signal and no provider AbortController tied to disconnection in [server/src/routes/ai.js](server/src/routes/ai.js:281).

Impact: disconnected users can still incur provider work and the UI cannot stop an active generation.

#### H5 - No key-rotation/re-encryption procedure or key-loss test

The schema records `keyVersion`, but decryption is hard-coded to the current environment key and there is no re-encryption or version dispatch implementation in [server/src/utils/aiVault.js](server/src/utils/aiVault.js:38). There is no documented backup or key-rotation drill.

Impact: key loss permanently makes existing credentials unusable; key rotation could silently invalidate all credentials.

### Medium

#### M1 - .env.example omits every AI setting

[server/.env.example](server/.env.example:1) does not document `AI_ENABLED`, `AI_ENCRYPTION_KEY`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_MODEL`, or `AI_DAILY_LIMIT`.

Impact: operators cannot safely configure or reproduce the implementation from the repository.

#### M2 - Test requests do not consume or reconcile the usage bucket

The credential test endpoint calls Cloudflare in [server/src/routes/ai.js](server/src/routes/ai.js:131) but does not reserve or reconcile a usage bucket. Chat reserves one request, as in [server/src/routes/ai.js](server/src/routes/ai.js:264), but provider token/Neuron usage is not reconciled.

Impact: test calls can be unbounded independently of the displayed daily limit and usage is request-estimated rather than provider-usage measured.

#### M3 - Conversation/message concurrency can collide

The message sequence is calculated from the current last message and then inserted in [server/src/routes/ai.js](server/src/routes/ai.js:271). The unique `{ conversation, sequence }` index prevents duplicate sequence rows but does not serialize generation; concurrent sends in the same conversation can race and fail with duplicate-key/incorrect ordering.

Impact: parallel sends are not reliably handled.

#### M4 - Repeated request IDs do not replay the SSE stream

Idempotency is checked through `AIMessage.requestId` in [server/src/routes/ai.js](server/src/routes/ai.js:261), but only a JSON `messageId` is returned. It does not replay the original SSE event sequence and is not a true retry protocol.

Impact: network retries can receive a JSON response where the UI expected SSE events.

#### M5 - Provider 429s and transient failures have no bounded retry policy

Cloudflare 429/5xx/timeout responses are classified only as generic temporary provider failure in [server/src/routes/ai.js](server/src/routes/ai.js:61). No `Retry-After`, bounded backoff, retry count, circuit breaker, or response accounting exists.

#### M6 - No usage or provider-attribution record

Only `AIUsageBucket` is implemented. The `AIMessage.usage` field exists, but Cloudflare usage is not captured and no actual-provider/upstream/credential-mode/latency/error record exists. Actual provider/model attribution is included in the completion event and message but not a dedicated usage/service-health model.

#### M7 - Retention/deletion policy is incomplete

Conversation deletion physically deletes messages and the conversation in [server/src/routes/ai.js](server/src/routes/ai.js:230). No TTL, scheduled purge, backup/deletion policy, account-deletion hook, or provider-side-retention notice implementation exists.

#### M8 - Credential status is incomplete

Status only distinguishes `untested`, `valid`, and `invalid`. It cannot represent expired, revoked, quota exhausted, account suspension, or provider-specific credential failure.

#### M9 - Account ID masking reveals four characters

The UI and config response mask only the displayed account ID by keeping its first four characters in [server/src/routes/ai.js](server/src/routes/ai.js:24). Account ID is generally non-secret, but the roadmap asks for masked provider identifiers and this output may be unnecessary.

#### M10 - Conversation UI has no delete/list controls

The page can auto-open one conversation and create a conversation, but it does not render the returned conversation list or deletion controls. The backend delete endpoint exists, but [client/src/pages/AI.jsx](client/src/pages/AI.jsx:23) does not use it.

### Low

#### L1 - Invalid AI master-key configuration may fall through in development

[server/src/utils/aiVault.js](server/src/utils/aiVault.js:10) accepts malformed nonempty key text and only uses/falls back to local development key behavior if it is not valid. This can make deployments generate unexpected behavior instead of failing fast.

#### L2 - Master-key file permissions are not verified after creation

The file is created with mode `0600`, but existing or replaced files are not permission-validated.

#### L3 - AI config response exposes the exact model and account-state metadata

The model allowlist is small, but `GET /api/ai/config` is owner-specific and expected for configuration.

### Passed controls

- Credentials are AES-GCM encrypted rather than plaintext or a reversible reversible encoding.
- Secret fields are select-excluded in Mongoose.
- Credential save/test/delete/config operations remain in the server process.
- No provider secret is sent in the frontend response or chat response.
- The provider Authorization header is created only inside the server.
- Provider request/response bodies are not written to application logs in the reviewed implementation.
- `.env` is ignored and is not present in Git status.
- All AI routers use the existing login/session/approved-role middleware.
- Conversation queries use owner ID.
- Credential operations use user ID.
- AI routes reject pending/deactivated/forced-password-change accounts via `requireRole`.
- The provider request has a 30-second timeout.
- The browser key field is cleared after a successful save.
- Revoke deletes the credential and preference provider/model fields.
- The 32-test suite and frontend production build pass.

## 3. Provider architecture review

### Common provider interface

**No.** `cloudflareGenerate()` is an inline function in [server/src/routes/ai.js](server/src/routes/ai.js:39). Gemini, Groq, and OpenRouter cannot be added by merely supplying an adapter unless a substantial refactor extracts provider generation, capabilities, credential shape, errors, usage, timeout, and routing.

### Provider-specific error classification

**No.** The implementation distinguishes 401/403 from other Cloudflare failures and marks credentials invalid, but 429, 5xx, timeout, malformed response, safety refusal, quota, and capability mismatches do not have stable provider-independent categories.

### Retry handling

**No.** There is one Cloudflare call and no bounded retry. `Retry-After`, backoff, and retry limits are absent.

### Configurable model selection

**Partial only.** `CLOUDFLARE_MODEL` selects one model and `PUT /preferences` accepts only that exact model in [server/src/routes/ai.js](server/src/routes/ai.js:163). It is not a capability registry or multi-provider model catalog.

### Provider health tracking

**No.** Status tracks credential health only. There is no provider circuit breaker or health record.

### Actual provider attribution

**Partial.** Chat completion and message metadata identify Cloudflare and the selected model in [server/src/routes/ai.js](server/src/routes/ai.js:307). It has no usage record and no upstream attribution needed for OpenRouter.

### Clean fallback mechanism

**No.** There is no provider route list, ordered fallback, billing-mode metadata, upstream exclusion, or fallback-on-quota policy.

### Provider conclusion

Adding Cloudflare, Gemini, Groq, and OpenRouter requires substantial gateway refactoring, not only one-file adapters:

- separate credential vault support for provider/account shapes;
- provider adapter interface and capability registry;
- normalized request/result/error/usage contract;
- route selection and fallback policy;
- real streaming abstraction;
- provider and upstream attribution;
- provider health/circuit state;
- provider-aware tests and model allowlisting.

## 4. Test coverage

### Tests specifically covering AI

Only one test in the existing suite covers AI:

- [server/test/api.test.js](server/test/api.test.js:477): unauthenticated `/api/ai/config` returns 401;
- approved demo intern receives disabled config;
- credential save shows Cloudflare metadata without ciphertext;
- preference accepts the Cloudflare model and notice;
- credential deletion clears the credential.

The remaining 31 tests passed and protect existing role/auth/assignment/quiz behavior, but they do not cover the AI implementation.

### Missing AI tests

| Area | Missing coverage |
|---|---|
| Credential encryption | Encrypt/decrypt roundtrip, wrong key, tampered ciphertext/tag/IV, 32-byte key formats, key loss. |
| Cross-account access | One account cannot list/test/replace/revoke another account's credential or conversation. |
| Invalid API keys | 401/403 Cloudflare response marks credential invalid and no secret/provider body leaks. |
| Expired/revoked credentials | Revoked credential yields 400/401 and an in-flight request cannot continue. |
| Provider timeouts | 30-second timeout mapped to a safe error and failed message persisted. |
| Usage-limit enforcement | Limit boundary, concurrent reservation, reset, test-call accounting, quota race. |
| Conversation ownership | Cross-account list/read/delete/message/retry and ObjectId mismatch behavior. |
| SSE failures | Client disconnect, upstream abort, partial-state persistence, malformed SSE, and duplicate event behavior. |
| Conversation deletion | Messages deleted and old direct message endpoints reject; concurrent send/delete behavior. |
| Provider error handling | 429 with Retry-After, 5xx, malformed JSON, invalid key, safety refusal, empty result. |
| Replacement | Untested/valid/invalid status and immediate chat behavior after replacement. |
| Request idempotency | Duplicate request returns original result/SSE semantics without double quota or sequence. |
| Sequence/concurrency | Concurrent sends in one conversation produce stable unique sequence and no lost turn. |

## 5. Environment and deployment readiness

### Required environment variables

Existing:

- `MONGODB_URI` for Atlas or hosted deployment; local practice database if unset.
- `JWT_SECRET` for production, at least 32 characters.
- `NODE_ENV=production` to enforce production settings.
- `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` for initial hosted admin seed.

AI-specific:

- `AI_ENCRYPTION_KEY` should be a 32-byte secret stored in the hosting secret manager.
- `AI_ENABLED=true` enables chat and credential testing.
- `CLOUDFLARE_ACCOUNT_ID` is required unless every user supplies an account ID.
- `CLOUDFLARE_MODEL` may explicitly select an allowlisted Cloudflare model.
- `AI_DAILY_LIMIT` may set the per-user per-day reserved-request cap.

No actual secret values are reproduced in this report.

### Generate an encryption secret

For a 64-character hex key:

```text
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Store the result only in the secret manager/environment. Do not place it in MongoDB, source control, logs, or `server/.env.example`. Rotate only through a tested re-encryption procedure.

### Cloudflare activation

1. Set `AI_ENCRYPTION_KEY`.
2. Set `CLOUDFLARE_ACCOUNT_ID` or require per-user account IDs.
3. Set and verify `CLOUDFLARE_MODEL`.
4. Set `AI_DAILY_LIMIT`.
5. Keep `AI_ENABLED=false` until UI, provider, legal/privacy, test, and retention gates pass.
6. Set `AI_ENABLED=true` only after deployment review.
7. Create an account-level Cloudflare API token with the least required Worker AI permission, then enter it through the Account UI.

### Migration/deployment

- No existing collections or routes require a destructive migration.
- Mongoose creates and indexes the new collections lazily.
- Deployment should pre-create/verify indexes or allow application startup index creation in an approved migration step.
- Back up the encryption key and database credential records together.
- Add the local key and AI environment template variables to the repository/host configuration before enabling.
- The existing `server/.env` is ignored and should not be committed. It contains deployment credentials and must be handled as sensitive if copied or exposed.

### Validation performed

- `npm test`: 32/32 server tests passed.
- `npm run build`: production React build passed.
- `git diff --check`: no whitespace errors.
- The build is only a syntax/bundle check; it does not catch the consent runtime reference issue.

## 6. Readiness classification

| Finding | Classification | Evidence |
|---|---|---|
| `acceptNotice` scope defect | High | [AI.jsx](client/src/pages/AI.jsx:77), [AI.jsx](client/src/pages/AI.jsx:137) |
| `.ai-local-key` not ignored | High | [aiVault.js](server/src/utils/aiVault.js:16), [.gitignore](.gitignore:1) |
| Replacement/revoke race and validity gaps | High | [ai.js](server/src/routes/ai.js:108), [ai.js](server/src/routes/ai.js:154), [ai.js](server/src/routes/ai.js:253) |
| No real SSE/provider streaming or cancellation | High | [ai.js](server/src/routes/ai.js:39), [ai.js](server/src/routes/ai.js:281), [AI.jsx](client/src/pages/AI.jsx:68) |
| No key rotation/re-encryption | High | [aiVault.js](server/src/utils/aiVault.js:38) |
| `.env.example` missing AI variables | Medium | [server/.env.example](server/.env.example:1), [config.js](server/src/config.js:32) |
| Test calls not usage-accounted | Medium | [ai.js](server/src/routes/ai.js:131) |
| Concurrent message sequence/collisions | Medium | [ai.js](server/src/routes/ai.js:271) |
| Idempotency is JSON-only, not SSE replay | Medium | [ai.js](server/src/routes/ai.js:261) |
| No 429/retry/error taxonomy | Medium | [ai.js](server/src/routes/ai.js:39) |
| No provider usage/health/attribution model | Medium | [AIUsageBucket.js](server/src/models/AIUsageBucket.js:1), [AIMessage.js](server/src/models/AIMessage.js:11) |
| No retention/TTL/account-deletion integration | Medium | [ai.js](server/src/routes/ai.js:230) |
| Credential status lacks expired/quota/revoked states | Medium | [AIProviderCredential.js](server/src/models/AIProviderCredential.js:13) |
| Account ID masking detail | Low | [ai.js](server/src/routes/ai.js:24) |
| Local conversation UI omissions | Medium | [AI.jsx](client/src/pages/AI.jsx:23) |
| Invalid key fallback in development | Low | [aiVault.js](server/src/utils/aiVault.js:10) |
| Key file permission verification absent | Low | [aiVault.js](server/src/utils/aiVault.js:16) |
| AES-256-GCM at rest | Passed | [aiVault.js](server/src/utils/aiVault.js:27) |
| Secret fields excluded from queries | Passed | [AIProviderCredential.js](server/src/models/AIProviderCredential.js:7) |
| Credentials not returned to frontend | Passed | [ai.js](server/src/routes/ai.js:17) |
| Credentials not logged | Passed | No logging of request/provider payload or secret; provider Authorization header exists only in server fetch code at [ai.js](server/src/routes/ai.js:40). |
| Owner credential filters | Passed | [ai.js](server/src/routes/ai.js:108), [ai.js](server/src/routes/ai.js:131), [ai.js](server/src/routes/ai.js:154) |
| Owner conversation filters | Passed | [ai.js](server/src/routes/ai.js:187), [ai.js](server/src/routes/ai.js:207), [ai.js](server/src/routes/ai.js:230), [ai.js](server/src/routes/ai.js:241) |
| Authentication/role middleware | Passed | [ai.js](server/src/routes/ai.js:12) |
| Backend prompt-access isolation | Passed | [ai.js](server/src/routes/ai.js:289); no tools or database calls are exposed to the model |
| Atomic reservation mechanism exists | Passed | [ai.js](server/src/routes/ai.js:264); concurrency edge cases still need dedicated testing |
| Credential revoke/delete behavior | Passed | [ai.js](server/src/routes/ai.js:154) |
| Existing server suite/build | Passed | 32 server tests and frontend production build passed |

## Required fixes before Phase 2

1. Fix the consent handler scope and add a frontend consent test or browser smoke test.
2. Add `.ai-local-key` and all secret/key patterns to ignore rules and secret scanning.
3. Define credential status transition rules and test replacement before chat use.
4. Refactor Cloudflare logic into a common provider adapter interface and normalize errors/usage.
5. Implement bounded timeout/retry/cancel behavior and real response streaming or accurately document non-streaming behavior.
6. Update `.env.example` and deployment documentation.
7. Add AI encryption, cross-account, conversation, deletion, timeout, retry, quota-race, and SSE tests.
8. Implement usage reconciliation and provider/actual-route attribution.
9. Add key rotation/re-encryption and backup-loss procedures.
10. Add conversation retention, deletion, and account-deletion behavior.

## Required fixes before enabling real users

- Complete legal/provider privacy and under-18 eligibility review.
- Establish an enforceable AI notice/consent version and privacy text.
- Use a provider and model specifically approved for the DHARA audience and data.
- Remove/fix development-only key behavior for production.
- Enforce real tests and provider credential status before chat.
- Prevent test calls and chat calls from bypassing budgets.
- Implement cancellation and honest interrupted/partial-state behavior.
- Prove cross-account isolation and conversation deletion.
- Configure backups, key recovery, retention, data-subject deletion, and incident response.
- Keep AI disabled by default and enable it only behind an approved staged rollout.
