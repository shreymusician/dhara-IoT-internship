# DHARA AI - Final Phase 1 Verification Audit

Date: 1 December 2026

Audit scope: actual working-tree implementation, Git diff/index/history, test suite, frontend build, and deployment documentation.

No source code, configuration, database records, dependencies, or environment variables were changed during this audit.

## 1. Executive verdict: FAIL

Phase 1 is not ready for Phase 2 or AI activation.

The corrective implementation passes the available unit/integration suite and build, fixes the consent scope and key ignore rules, and adds useful streaming and adapter abstractions. However, the audit found unresolved correctness and testability gaps:

1. Production startup does not validate AI encryption configuration; missing/invalid keys fail only when encryption is used.
2. Historical-key and wrong-key behavior is only partially tested. The suite does not test a real `v1` to `v2` migration or missing historical-key behavior.
3. Failed chat/provider requests consume quota but are not reconciled/refunded, and concurrent first-bucket creation has no duplicate-key handling.
4. Concurrent send sequence can be left with gaps or an incorrect rollback state.
5. Cloudflare timeout classification, 429/5xx live behavior, browser disconnect behavior, and partial persistence are not covered by adequate integration tests.
6. Browser consent, streaming, Stop Generation, and conversation deletion have no browser-test coverage.
7. Retention/scheduled deletion and account-deletion integration are not implemented.

AI remains disabled in [server/.env.example](server/.env.example:26). This audit does not enable it.

## 2. Verified fixes from the original review

### Passed or substantially verified

- **Consent handler scope fixed:** `acceptNotice` is now declared in component scope and used by the consent button in [client/src/pages/AI.jsx](client/src/pages/AI.jsx:78) and [client/src/pages/AI.jsx](client/src/pages/AI.jsx:192).
- **Backend consent is versioned:** `PUT /api/ai/preferences` requires `noticeVersion === ai-notice-v1` and `accepted === true` in [server/src/routes/ai.js](server/src/routes/ai.js:216).
- **Chat blocks missing consent:** [server/src/routes/ai.js](server/src/routes/ai.js:313) checks preference and returns 403.
- **Chat blocks untested credentials:** [server/src/routes/ai.js](server/src/routes/ai.js:329) requires `status === 'valid'`.
- **Credential fields are select-excluded:** `ciphertext`, `iv`, and `authTag` use `select: false` in [server/src/models/AIProviderCredential.js](server/src/models/AIProviderCredential.js:7).
- **Credential API responses are redacted:** [server/src/routes/ai.js](server/src/routes/ai.js:25) returns provider, masked account ID, fingerprint, status, version, and test time only.
- **Owner-scoped credentials:** save/test/delete queries include `req.user._id` in [server/src/routes/ai.js](server/src/routes/ai.js:137), [server/src/routes/ai.js](server/src/routes/ai.js:174), and [server/src/routes/ai.js](server/src/routes/ai.js:199).
- **Owner-scoped conversations:** list/read/delete/message operations filter by `owner: req.user._id` in [server/src/routes/ai.js](server/src/routes/ai.js:265), [server/src/routes/ai.js](server/src/routes/ai.js:287), [server/src/routes/ai.js](server/src/routes/ai.js:318), and [server/src/routes/ai.js](server/src/routes/ai.js:309).
- **Role middleware exists:** every `/api/ai` route uses `requireLogin` and `requireRole('admin', 'mentor', 'intern')` in [server/src/routes/ai.js](server/src/routes/ai.js:15).
- **Real Cloudflare streaming path exists:** `stream: true`, provider reader, incremental `onDelta`, and SSE writes exist in [server/src/ai/cloudflareAdapter.js](server/src/ai/cloudflareAdapter.js:67) and [server/src/routes/ai.js](server/src/routes/ai.js:389).
- **Frontend incremental parsing exists:** [client/src/pages/AI.jsx](client/src/pages/AI.jsx:5) parses SSE blocks and [client/src/pages/AI.jsx](client/src/pages/AI.jsx:111) appends delta text.
- **Stop Generation exists:** [client/src/pages/AI.jsx](client/src/pages/AI.jsx:255) aborts the browser `AbortController`.
- **Browser disconnect abort exists:** [server/src/routes/ai.js](server/src/routes/ai.js:393) aborts the upstream controller on `res.close` when the response is incomplete.
- **Credential/conversation revocation abort tracking exists:** [server/src/routes/ai.js](server/src/routes/ai.js:34), [server/src/routes/ai.js](server/src/routes/ai.js:57), [server/src/routes/ai.js](server/src/routes/ai.js:199), and [server/src/routes/ai.js](server/src/routes/ai.js:309).
- **Provider adapter contract exists:** normalized categories are defined in [server/src/ai/providerContract.js](server/src/ai/providerContract.js:1); Cloudflare is isolated in [server/src/ai/cloudflareAdapter.js](server/src/ai/cloudflareAdapter.js:4).
- **No extra provider or Phase 2 feature was added.**

## 3. Audit 1 - Secret and credential safety

### Ignore and index verification

The following ignore checks were run:

```text
git check-ignore -v server/.ai-local-key server/.env server/.local-secret
```

Evidence:

- `.gitignore:6` ignores `server/.ai-local-key`.
- `.gitignore:5` ignores `server/.local-secret`.
- `.gitignore:8` ignores `server/.env`.
- `git ls-files` returned no entries for `server/.env`, `server/.ai-local-key`, or `server/.local-secret`.
- `git ls-files '*.pem' '*.key'` did not return tracked secret files.

The current index contains no tracked PEM/key files or the named local secret files.

Other ignore patterns include `server/.env*.local`, `*.pem`, `*.key`, `node_modules`, and build output in [.gitignore](.gitignore:1).

### Git history methodology

Checks performed:

1. `git ls-files` for `.env`, `.ai-local-key`, `.local-secret`, `*.pem`, and `*.key`.
2. `git log --all --name-only --` for env/secret/key-like path names.
3. `git grep` across every reachable commit for recognizable MongoDB URI, Gemini, Groq-style token, and bearer-secret formats.
4. `git log -G` and `git log -p -G` for `mongodb+srv://`, `AI_ENCRYPTION_KEY`, and Cloudflare bearer patterns.

No matched secret value was found in reachable Git history. The current ignored `server/.env` is present locally and contains deployment credential fields, but it was not present in the index or matched in reachable history.

Limitations:

- Regex checks do not prove that arbitrary/custom secret formats, passwords, or old provider formats were absent.
- Unreachable, pruned, rewritten, or deleted branch history was not fully recoverable and was not examined.
- Git objects or remote repository history outside this checkout were not scanned.
- The current review/correction files are documentation and contain variable names, not actual secret values.

Therefore: **no evidence of an already committed secret was found**, but this is not a cryptographic guarantee over all history.

### Production key startup

Production missing-key probe:

```text
NODE_ENV=production
AI_ENCRYPTION_KEY=
```

With a valid 32-character JWT, calling `encryptSecret()` returned:

```text
FAIL_SAFE=500:AI encryption is not configured.
```

Invalid-key probe returned:

```text
FAIL_SAFE=500:AI encryption key configuration is invalid.
```

Evidence:

- Missing/invalid key behavior is in [server/src/utils/aiVault.js](server/src/utils/aiVault.js:15) and [server/src/utils/aiVault.js](server/src/utils/aiVault.js:25).
- However, [server/src/config.js](server/src/config.js:32) only reads and stores the key. It does not validate `AI_ENCRYPTION_KEY` during application startup.
- Therefore production startup itself continues until credential encryption/decryption is first requested.

This is **not fully verified as startup-fail-fast**. It is safe at use time but not at startup.

### Secret exposure

- No provider secret or encryption secret is written to the frontend response shape in [server/src/routes/ai.js](server/src/routes/ai.js:25).
- Provider Authorization headers exist only in [server/src/ai/cloudflareAdapter.js](server/src/ai/cloudflareAdapter.js:39).
- No application log statement was found that prints `ciphertext`, `authTag`, provider response bodies, or decrypted credentials.
- Provider and credential failures are converted to generic route errors.

## 4. Audit 2 - Encryption and existing credential compatibility

### Implementation

AES-256-GCM is implemented in [server/src/utils/aiVault.js](server/src/utils/aiVault.js:58):

- random 12-byte IV;
- AES-256-GCM cipher;
- ciphertext, IV, auth tag, and key version envelope;
- default key version `v1`;
- historical key lookup via `AI_ENCRYPTION_OLD_KEYS`;
- re-encryption by decrypting one envelope and encrypting with the active key.

Existing credentials remain compatible if:

- they contain `keyVersion: v1`; and
- the active key remains exactly the key originally used; or
- `AI_ENCRYPTION_OLD_KEYS` contains `{"v1":"old-key"}` during migration.

The initial implementation's credential model always used `keyVersion: v1`, and the original vault used the environment key or local key. The correction did not alter the ciphertext/key semantics, so credentials remain decryptable by supplying the same key and version.

### Key rotation

[server/src/re-encrypt-ai-credentials.js](server/src/re-encrypt-ai-credentials.js:1) queries credentials whose `keyVersion` differs from the active version and re-encrypts them sequentially.

It has no transaction or rollback. A mid-run failure can leave a mixture of old and new envelopes. This is not silent under normal decryption errors, but it is not all-or-nothing.

### Test evidence

Available tests in [server/test/ai.test.js](server/test/ai.test.js:1):

| Case | Test | Result |
|---|---|---|
| Encryption/decryption roundtrip | `AI credential envelope roundtrip uses authenticated encryption` | Passed |
| Ciphertext not plaintext | Same test | Passed |
| Auth-tag tampering | Same test modifies `authTag` | Passed |
| Re-encryption envelope | `AI credential re-encryption and historical envelope support` | Passed |

Missing tests:

- wrong active encryption key;
- missing or malformed historical key;
- ciphertext/IV tampering separately;
- real `v1` to `v2` key migration;
- historical decryption from `AI_ENCRYPTION_OLD_KEYS`;
- re-encryption script partial-failure recovery;
- existing credential compatibility against a database record;
- key rollback/recovery.

The auth-tag test is valid but does not prove separate IV/ciphertext tampering or wrong-key behavior.

### Existing credential compatibility assessment

No database migration is required for existing `v1` envelopes, provided the original key remains available. The correction does not invalidate existing ciphertext or tags.

However, the existing code has never been tested against the two-key migration scenario. Compatibility is implementation-verified but not operation-tested.

### Backup and recovery

The correction document provides manual backup/key-rotation steps in [DHARA_AI_PHASE1_CORRECTIONS.md](DHARA_AI_PHASE1_CORRECTIONS.md:74). The `.env.example` documents old-key configuration in [server/.env.example](server/.env.example:28).

Missing from implementation/documentation:

- automated backup procedure;
- key checksum/version manifest;
- rollback runbook;
- exact verification query for incomplete re-encryption;
- alerting for decryption failures;
- tested disaster recovery.

## 5. Audit 3 - Provider adapter

### Normalized structures

[server/src/ai/providerContract.js](server/src/ai/providerContract.js:1) defines provider-independent error categories and `AIProviderError` metadata.

Cloudflare returns a normalized result containing:

- `content`;
- `usage`;
- `usageSource`;
- `provider`;
- `model`.

Streaming calls deliver normalized delta text through `onDelta`.

Route handlers no longer contain provider URL construction or provider response parsing. Provider-specific HTTP behavior is isolated in [server/src/ai/cloudflareAdapter.js](server/src/ai/cloudflareAdapter.js:4).

### Capability and model validation

The adapter declares `text`, `streaming`, and `structuredOutput` capabilities. It does not currently consume those capabilities to gate route requests.

Model validation occurs in route preference/configuration logic, but Cloudflare test/chat use `CLOUDFLARE_MODEL` or preference values:

- [server/src/routes/ai.js](server/src/routes/ai.js:228) exposes only the configured model.
- [server/src/routes/ai.js](server/src/routes/ai.js:216) rejects a preference model that differs from `CLOUDFLARE_MODEL`.

This is suitable for a single model, but it is not a full provider capability/model registry.

### Timeouts and retries

Cloudflare fetches use `AbortSignal.any` plus a 30-second timeout in [server/src/routes/ai.js](server/src/routes/ai.js:389).

The router retries:

- `rate_limit`;
- `provider_unavailable`;
- `timeout`;
- `network_failure`.

It does not retry authentication, malformed response, invalid request, unsupported capability, or safety refusal.

Maximum attempts is two and the delay is bounded to 4 seconds in [server/src/ai/providerRouter.js](server/src/ai/providerRouter.js:8).

Unresolved issues:

- `AbortSignal.timeout` commonly reports `TimeoutError`, but [server/src/ai/cloudflareAdapter.js](server/src/ai/cloudflareAdapter.js:49) only recognizes `AbortError` and otherwise maps all fetch exceptions to `network_failure`.
- `TimeoutError` will therefore still retry through `network_failure`, but will be surfaced as provider/network rather than normalized timeout.
- There is no test for timeout or abort classification.
- 429 `Retry-After` parsing exists, but no test verifies header parsing or retry delay.
- 5xx mapping exists but no test verifies retry or safe final error.
- Safety refusals are not explicitly distinguished from invalid requests.
- Quota exhaustion from Cloudflare is not explicitly classified.

### Permanent credential failures

401/403 maps to `authentication_failure`, and `canRetry` excludes it. The credential is marked invalid/unavailable in test/chat routes.

This part is implemented and reusable.

### Future-provider readiness

Reusable:

- normalized provider error category object;
- normalized result shape;
- provider router retry skeleton;
- AbortController/timeout integration;
- Cloudflare test separation;
- provider/model fields in messages.

Still incomplete:

- generic credential vault interface for provider-specific account/key fields;
- model capability registry;
- provider catalog;
- provider health/circuit breaker;
- provider-attributed usage record;
- upstream/provider attribution for aggregators;
- provider fallback route policy;
- capability validation at route/adapter boundary;
- provider-specific streaming parsers;
- structured-output support.

Gemini/Groq/OpenRouter would require new adapters plus gateway registry changes.

## 6. Audit 4 - Streaming and cancellation

### Complete trace

Browser:

1. `send()` POSTs to `/api/ai/conversations/:id/messages` with an `AbortController` in [client/src/pages/AI.jsx](client/src/pages/AI.jsx:91).
2. The frontend reads `response.body.getReader()` incrementally.
3. It splits complete blank-line-delimited SSE blocks and appends delta text.
4. Stop Generation calls `generationController.abort()`.

Backend:

1. [server/src/routes/ai.js](server/src/routes/ai.js:334) validates ownership, enabled state, consent, credential, and content.
2. A user turn and usage reservation are established.
3. SSE headers are set.
4. An upstream AbortController is registered by credential and conversation.
5. Browser `res.close` aborts the upstream controller.
6. The Cloudflare reader calls `onDelta`, which writes `message.delta` SSE and accumulates `partial`.
7. Success writes `message.completed` and persists a complete assistant message.
8. Failure writes a safe `error` event and persists partial/failed assistant state.

Provider:

1. Cloudflare is called with `stream: true`.
2. Incremental SSE/JSON lines are parsed.
3. `text` chunks are returned through `onDelta`.

### Verification matrix

| Item | Evidence | Adequacy |
|---|---|---|
| Incremental SSE sent | `sse(res, 'message.delta')` in [server/src/routes/ai.js](server/src/routes/ai.js:402) | Implemented, no end-to-end test |
| Frontend parses incrementally | Reader loop in [client/src/pages/AI.jsx](client/src/pages/AI.jsx:111) | Implemented, no browser test |
| Stop Generation | AbortController `.abort()` in [client/src/pages/AI.jsx](client/src/pages/AI.jsx:255) | Implemented, no browser test |
| Browser disconnect abort | `res.on('close')` and `controller.abort()` in [server/src/routes/ai.js](server/src/routes/ai.js:393) | Implemented, no integration test |
| Partial response | `partial` accumulated and stored as `partial` or `failed` in [server/src/routes/ai.js](server/src/routes/ai.js:430) | Implemented, no disconnect test |
| Provider errors | Normalized event categories in [server/src/routes/ai.js](server/src/routes/ai.js:430) | Implemented, no Cloudflare mock SSE integration |
| Non-streaming fallback | Adapter has `stream === false` JSON path in [server/src/ai/cloudflareAdapter.js](server/src/ai/cloudflareAdapter.js:91) | Implemented, no explicit route test |

The Cloudflare adapter mock test proves incremental callback behavior only. It does not start Express, open an SSE response, disconnect a browser, or verify persisted partial state.

## 7. Audit 5 - Consent, authorization, and data isolation

### Consent

Consent is versioned by `ai-notice-v1`. The backend stores `noticeVersion` and `acceptedAt` in [server/src/models/AIUserPreference.js](server/src/models/AIUserPreference.js:1).

Chat blocks consent missing from the preference model.

No browser test proves the button can successfully call the API and refresh config. Server test `DHARA AI consent and conversations are owned and delete safely` proves false consent returns 400 and true consent returns 200.

### Credentials

Untested credentials cannot chat because status is checked at [server/src/routes/ai.js](server/src/routes/ai.js:329). Invalid/revoked/unavailable states block chat.

Invalid credentials are marked invalid only on test/chat auth failures.

### Conversations

Cross-account read/delete/message tests exist in [server/test/api.test.js](server/test/api.test.js:505).

The test uses a different demo intern and asserts 404 for read/delete/message.

Every conversation operation filters by owner. No direct message query bypasses conversation ownership.

### Feature-disabled routes

The config endpoint does not disclose private resources, but reports credential metadata and usage for the authenticated owner. It does not leak another owner.

Conversation creation/list/read/delete routes remain callable with `AI_ENABLED=false` when ownership is valid. Chat itself returns 503. This does not expose another account but may allow conversation lifecycle use while the feature is disabled.

### Revocation

Credential revoke/delete aborts in-process controllers. In-flight chat then finds no/changed credential and stores partial state with an interrupted or invalid credential result.

No test exercises replacement or revoke during an active stream.

## 8. Audit 6 - Usage, concurrency and retention

### Daily limit

Reservation uses an atomic MongoDB filter and `$inc` in [server/src/routes/ai.js](server/src/routes/ai.js:61).

It is **not fully verified for concurrent first-bucket creation**:

- no test creates the bucket from multiple simultaneous requests;
- MongoDB upsert concurrent writes can produce duplicate-key outcomes;
- the route does not catch duplicate-key and retry;
- no test enforces 429 at the exact limit.

Test-key operations call `accountProviderUsage`, which reserves a bucket in [server/src/routes/ai.js](server/src/routes/ai.js:170). It cannot silently bypass limits.

### Failed provider accounting

Chat and test reservations remain in `reserved` even on provider failure. The implementation does not decrement/reconcile failed requests.

This is distinguishable from provider usage: the bucket is reservation accounting, not actual provider usage. It does not expose provider reported usage in a usage record.

No failed-provider refund test exists.

### Usage metadata

Assistant message `usage` stores provider usage or estimated usage in [server/src/routes/ai.js](server/src/routes/ai.js:419).

Streaming currently always sets `usageSource: estimated`.

Non-streaming can set provider usage only when the provider response exposes `result.usage`.

No dedicated usage record exists for latency, status, credential mode, upstream, or provider health.

### Concurrent ordering

`AIConversation.nextSequence` is atomically incremented by 2 in [server/src/routes/ai.js](server/src/routes/ai.js:365).

The implementation reserves both message sequences before provider work.

Gaps remain possible if a later operation is not reconciled:

- quota failure deletes the user message and decrements `nextSequence` by 2;
- concurrent sends can race with that rollback;
- a concurrent send can receive sequence values based on the shared counter before the first rollback;
- no test covers this interleaving.

The unique `{conversation, sequence}` index prevents duplicate sequence rows but does not prevent incorrect gaps.

### Idempotency

Completed request replay emits the complete stored assistant text and a replayed completion event.

Requests in progress return 409.

Interrupted/partial requests replay an interruption error.

No test covers duplicate completed request replay or concurrent duplicate request IDs.

The idempotency implementation is not full SSE replay state with provider usage metadata or original timing.

### Retention and deletion

Conversation delete removes messages and the conversation in [server/src/routes/ai.js](server/src/routes/ai.js:309).

There is no TTL or scheduled retention job.

There is no account-deletion hook. The existing application has no account-deletion operation; AI records are therefore not integrated into account deletion.

## 9. Audit 7 - Test coverage matrix

### Command results

Server:

```text
npm test
38 tests
38 passed
0 failed
EXIT_CODE=0
```

Frontend:

```text
npm run build
Vite production build completed
79 modules transformed
EXIT_CODE=0
```

### Matrix

| Requirement | Test file | Test name | Result | Remaining gap |
|---|---|---|---|---|
| AES-GCM credential encryption | `server/test/ai.test.js` | `AI credential envelope roundtrip uses authenticated encryption` | Passed | Wrong-key test absent |
| Ciphertext not plaintext | Same test | Same test | Passed | No independent ciphertext/IV tamper tests |
| Modified auth tag rejected | Same test | Same test | Passed | Real tag replacement/ciphertext cases absent |
| Re-encryption | `server/test/ai.test.js` | `AI credential re-encryption and historical envelope support` | Passed | Does not switch actual key versions or historical key map |
| Missing historical key | None | None | Not tested | High gap |
| Cloudflare stream parser | `server/test/ai.test.js` | `Cloudflare stream line parser extracts incremental text` | Passed | No malformed line/network integration |
| Invalid Cloudflare credential | `server/test/ai.test.js` | `Cloudflare adapter classifies invalid credentials` | Passed | Route/database credential transition absent |
| Cloudflare incremental stream | `server/test/ai.test.js` | `Cloudflare adapter streams incremental chunks` | Passed | No Express/SSE/browser test |
| 429 Retry-After | None | None | Not tested | Missing |
| 5xx retry | None | None | Not tested | Missing |
| Timeout | None | None | Not tested | Missing |
| Provider outage | None | None | Not tested | Missing |
| Malformed response | None | None | Not tested | Missing |
| Permanent credential not retried | No route/provider test | None | Not tested | Missing |
| Unauthenticated AI config | `server/test/api.test.js` | `DHARA AI config and credential lifecycle stay owner-scoped` | Passed | Cross-account credentials only weakly covered |
| Credential response secrecy | Same test | Same test | Passed | Only plaintext field `ciphertext`; no API-key/IV/auth-tag assertions |
| Credential save/delete lifecycle | Same test | Same test | Passed | Replacement, revoked, invalid, unavailable transitions absent |
| Consent false/true | `server/test/api.test.js` | `DHARA AI consent and conversations are owned and delete safely` | Passed | Browser flow absent |
| Conversation create/read/delete | Same test | Same test | Passed | Concurrent deletion absent |
| Cross-account conversation isolation | Same test | Same test | Passed | Credential and SSE isolation absent |
| Daily limit boundary | None | None | Not tested | Missing |
| Concurrent quota reservation | None | None | Not tested | Missing |
| Test-key usage accounting | None | None | Not tested | Missing |
| Failed-request reconciliation | None | None | Not tested | Missing |
| Concurrent message ordering | None | None | Not tested | Missing |
| Duplicate request idempotency | None | None | Not tested | Missing |
| Browser disconnect/cancellation | None | None | Not tested | Missing |
| Interrupted partial state | None | None | Not tested | Missing |
| Stop Generation UI | None | None | Not tested | Missing |
| Frontend consent flow | None | None | Not tested | Missing |
| Frontend conversation list/delete | None | None | Not tested | Missing |

## 10. Audit 8 - Documentation and deployment readiness

### Corrections document

[DHARA_AI_PHASE1_CORRECTIONS.md](DHARA_AI_PHASE1_CORRECTIONS.md) accurately records implemented features and openly lists browser automation, live Cloudflare, retention, account deletion, provider health, and provider legal eligibility as remaining limitations.

It overstates "production never falls back" in [DHARA_AI_PHASE1_CORRECTIONS.md](DHARA_AI_PHASE1_CORRECTIONS.md:21): missing/invalid key behavior fails at key use, but startup validation is not present.

### Roadmap

[DHARA_AI_IMPLEMENTATION_ROADMAP.md](DHARA_AI_IMPLEMENTATION_ROADMAP.md) includes a corrective architecture section.

It does not provide a migration or deployment runbook for existing encrypted credentials, exact rollout order, or key backup verification.

### Environment template

[server/.env.example](server/.env.example:24) documents AI variables:

- `AI_ENABLED`;
- `AI_ENCRYPTION_KEY`;
- `AI_ENCRYPTION_KEY_VERSION`;
- `AI_ENCRYPTION_OLD_KEYS`;
- `CLOUDFLARE_ACCOUNT_ID`;
- `CLOUDFLARE_MODEL`;
- `AI_DAILY_LIMIT`.

Missing safeguards/documentation:

- startup fail-fast behavior;
- validation ranges and types for `AI_DAILY_LIMIT`;
- key-generation command;
- key backup procedure;
- key recovery after loss;
- exact Cloudflare account/token permissions;
- Cloudflare model certification status;
- provider data/privacy notice;
- under-18 eligibility;
- retention period and deletion behavior;
- provider-side deletion limitation;
- monitoring/alerting.

No actual secret values are included.

## 11. Unresolved findings

### High

1. Production startup does not validate AI encryption configuration.
2. Failed provider requests consume reserved usage and are not reconciled/refunded.
3. Concurrent quota and sequence behavior lacks tests and duplicate-key/rollback handling.
4. Key migration and missing-historical-key behavior lacks operation tests.
5. Browser disconnect/provider streaming lacks end-to-end and disconnect tests.

### Medium

1. Timeout classification can identify `TimeoutError` as network failure.
2. 429/5xx/live/provider outage behavior lacks tests.
3. Safety refusal and quota exhaustion are not distinct normalized categories.
4. Streaming usage is always estimated.
5. Provider health/circuit-breaker and dedicated usage-attribution records are absent.
6. Idempotency replay is partial and no duplicate-request/concurrency test exists.
7. Account-deletion and retention/scheduled deletion are absent.
8. Frontend consent/stream/Stop/conversation behavior lacks browser tests.
9. Re-encryption script is sequential and has no transaction/rollback runbook.
10. Credential replacement/revoke behavior lacks active-stream integration tests.

### Low

1. Account ID masking is conservative.
2. Exact Cloudflare stream parser format may vary and needs real/provider mock contract tests.
3. `AI_DAILY_LIMIT` lacks explicit production validation.
4. Provider/model static configuration is not a full model catalog.
5. Some correction documentation could be more explicit about startup validation and first-bucket race.

## 12. Conditions before Phase 2

All of the following must be satisfied before Phase 2 begins:

1. Add startup validation for all AI environment variables and key formats.
2. Add tests for wrong key, missing old key, real key-version migration, and re-encryption rollback.
3. Add `v1` to `v2` migration exercise against synthetic stored credentials.
4. Add explicit failed-request quota reconciliation or define and test an approved non-refundable request charge.
5. Fix/test concurrent first-bucket creation and concurrent sequence rollback.
6. Add Express/SSE/AbortController integration tests for browser disconnect and partial persistence.
7. Add Cloudflare 429, 5xx, timeout, malformed response, invalid key, and live contract tests.
8. Correct timeout classification to preserve `timeout` as a normalized category.
9. Add browser tests for consent, streaming display, Stop Generation, and conversation deletion.
10. Add or document a configurable retention policy, scheduled deletion, and account-deletion integration decision.
11. Complete provider/privacy/legal/under-18 approval and disclosure work.
12. Add provider usage/health attribution or explicitly defer it with an approved Phase 2 boundary.

## 13. Final audit conclusion

**FAIL** for proceeding to Phase 2.

The implementation is structurally improved and the existing test suite/build pass, but it lacks enough security/reliability evidence for the database, provider, streaming, concurrency, key-rotation, and real-browser behavior that must underpin future AI features.
