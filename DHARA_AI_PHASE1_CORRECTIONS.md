# DHARA AI - Phase 1 Corrective Engineering Sprint

Date: 1 December 2026

Scope: security and reliability corrections to Phase 1 only. No Intern AI, Mentor AI, DHARA Quiz AI, Cohort Admin AI, Gemini, Groq, or OpenRouter integration was added. AI activation remains disabled by default.

## Issues addressed

### H1 - Consent mechanism

- Moved consent handling into the top-level React component scope in [client/src/pages/AI.jsx](client/src/pages/AI.jsx).
- Added a versioned `ai-notice-v1` consent check in the frontend and backend.
- Backend preference acceptance now requires the exact notice version and `accepted: true`.
- Chat requires the accepted notice, a valid credential, and `AI_ENABLED=true`.
- Consent API failures use the existing `useAction` error display.
- Consent is not inferred from frontend state: the server verifies `AIUserPreference.noticeVersion`.
- Added a server integration test that rejects false consent and accepts versioned consent.

Remaining frontend limitation: no established React browser-test dependency exists in the repository, so the server consent lifecycle is tested but a browser automation suite was not introduced.

### H2 - Local encryption key protection

- Added `server/.ai-local-key`, local environment variants, PEM/key files, and `.env` variants to [.gitignore](.gitignore).
- Development creates `server/.ai-local-key` with restrictive permissions and corrects permissive existing permissions.
- Production never falls back to a generated local key; missing or malformed production configuration fails safely.
- Sensitive-file tracking was checked with `git ls-files` and `git log --` for `.env`, `.ai-local-key`, and `.local-secret`.
- Neither `.env` nor `.ai-local-key` is tracked. The local key file is currently untracked and ignored.
- Git history search found no credential or AI encryption secret commit. If a secret is ever committed, rotate it and re-encrypt credentials before restoring service.

Existing local credentials depend on `server/.ai-local-key`. It was not deleted.

### H3 - Credential lifecycle

- Added `untested`, `valid`, `invalid`, `revoked`, and `unavailable` states in [server/src/models/AIProviderCredential.js](server/src/models/AIProviderCredential.js).
- Added `credentialVersion`.
- Replacement increments the credential version and resets status to `untested`.
- Chat requires `status === 'valid'`.
- Preferences now require notice acceptance but do not bypass credential validation at chat time.
- Replacement and deletion abort tracked in-flight provider requests.
- Revoke/delete first marks the credential revoked, aborts active controllers, then removes it.
- API responses never contain ciphertext, IV, auth tag, or plaintext secret.

Lifecycle documentation:

1. Save replacement -> `untested`.
2. Test succeeds -> `valid`.
3. Test/auth provider rejects -> `invalid` or `unavailable`.
4. Provider 429/rate/provider failure -> `unavailable`.
5. Delete/revoke -> active requests aborted, credential record removed.

### H4 - Streaming and cancellation

- Added a Cloudflare provider adapter with `stream: true` in [server/src/ai/cloudflareAdapter.js](server/src/ai/cloudflareAdapter.js).
- SSE now forwards provider chunks incrementally and emits completion/error events.
- Provider chunks are persisted as a complete assistant message only after generation succeeds.
- Partial provider output is stored with `partial` state on interruption.
- Added `res.on('close')` upstream abort handling.
- Added credential and conversation AbortController registries.
- Frontend uses `fetch` with incremental ReadableStream/SSE parsing.
- Frontend has a Stop Generation control.
- Conversation deletion and credential replacement/revoke abort active generation.
- Non-streaming fallback remains explicit in the adapter; it does not claim incremental streaming.

### H5 - Encryption key versioning and rotation

- Added active key version `AI_ENCRYPTION_KEY_VERSION`, default `v1`.
- Added `AI_ENCRYPTION_OLD_KEYS` JSON historical-key configuration.
- New envelopes store `keyVersion`.
- Decryption resolves the historical key version instead of always using the active key.
- Missing historical keys produce a safe server error without exposing key material.
- Added a controlled re-encryption utility and script:
  `npm run re-encrypt-ai-credentials -w server`
- The script re-encrypts only credentials whose key version differs from the active version.
- Added unit tests for encryption roundtrip, wrong/tampered authentication data, and re-encryption.

Secure procedure:

1. Back up the database credential collection and existing key values.
2. Configure the old key map and a new active key/version.
3. Start the application to verify deployment configuration.
4. Run the re-encryption script.
5. Verify old-key-dependent credentials are gone and test credentials.
6. Retain old keys only until the migration is verified, then revoke/remove them from secret storage.

### Provider-independent architecture

- Added [server/src/ai/providerContract.js](server/src/ai/providerContract.js).
- Added [server/src/ai/cloudflareAdapter.js](server/src/ai/cloudflareAdapter.js).
- Added [server/src/ai/providerRouter.js](server/src/ai/providerRouter.js).
- Provider route handlers now call the normalized contract instead of embedding provider HTTP behavior.
- Normalized categories include authentication failure, invalid request, rate limit, quota exhaustion, provider unavailable, timeout, network failure, unsupported capability, safety refusal, and malformed response.
- Cloudflare generation supports validation, streaming/non-streaming generation, provider usage metadata, timeout/cancellation, and actual provider/model attribution.

Gemini, Groq, and OpenRouter remain unimplemented.

### Usage, concurrency and idempotency

- Test-request calls reserve a daily usage bucket.
- Chat requests reserve quota after inserting the user turn and before provider work.
- Quota reservation uses an atomic MongoDB filter and `$inc`.
- Concurrent user turns use an atomic `AIConversation.nextSequence` increment.
- The assistant sequence is reserved with the user sequence in the same conversation update.
- Repeated request IDs replay completed assistant messages as an SSE completed event.
- A request with a user turn but no assistant turn is reported as already in progress.
- Unique conversation/request/role indexes discourage duplicate turns.
- Failed/quota-blocked requests remove the reserved turn and roll sequence back.
- Provider usage metadata is stored with `provider` and `usageSource`.
- `estimated` usage remains explicitly distinguishable from provider-reported usage.
- Bounded retry support exists for rate limit, provider outage, timeout and network failure.
- Invalid credential, malformed, invalid-request and safety categories are not retried.
- 429 `Retry-After` is passed from Cloudflare to the retry router.

Remaining limitation: provider-reported usage is model-dependent and not all Cloudflare responses expose it.

### Environment and deployment

- Updated [server/.env.example](server/.env.example).
- Added and documented `AI_ENABLED`, `AI_ENCRYPTION_KEY`, `AI_ENCRYPTION_KEY_VERSION`, `AI_ENCRYPTION_OLD_KEYS`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_MODEL`, and `AI_DAILY_LIMIT`.
- AI remains disabled by default.
- Production configuration requires `AI_ENCRYPTION_KEY`; no local-key fallback is allowed.

### Conversation lifecycle

- Added conversation listing, creation, owner-scoped reads, and deletion.
- Added delete-during-generation abort handling.
- Conversation deletion removes messages and the conversation.
- Cross-account conversation operations return not found.
- Retention is not implemented as an automatic TTL. The existing policy remains approval-dependent and is intentionally represented as configurable/future, not an invented period.
- Account deletion is not currently a supported account lifecycle operation in the existing application, so AI account-deletion hooks could not be integrated without expanding unrelated account behavior.

## Files modified

- [.gitignore](.gitignore)
- [server/.env.example](server/.env.example)
- [server/package.json](server/package.json)
- [server/src/config.js](server/src/config.js)
- [server/src/utils/aiVault.js](server/src/utils/aiVault.js)
- [server/src/routes/ai.js](server/src/routes/ai.js)
- [server/src/models/AIProviderCredential.js](server/src/models/AIProviderCredential.js)
- [server/src/models/AIConversation.js](server/src/models/AIConversation.js)
- [server/src/models/AIMessage.js](server/src/models/AIMessage.js)
- [client/src/pages/AI.jsx](client/src/pages/AI.jsx)
- [client/src/styles.css](client/src/styles.css)
- [server/test/api.test.js](server/test/api.test.js)
- [DHARA_AI_IMPLEMENTATION_ROADMAP.md](DHARA_AI_IMPLEMENTATION_ROADMAP.md)

## New files

- [server/src/ai/providerContract.js](server/src/ai/providerContract.js)
- [server/src/ai/cloudflareAdapter.js](server/src/ai/cloudflareAdapter.js)
- [server/src/ai/providerRouter.js](server/src/ai/providerRouter.js)
- [server/src/re-encrypt-ai-credentials.js](server/src/re-encrypt-ai-credentials.js)
- [server/test/ai.test.js](server/test/ai.test.js)

## Tests added

- Credential envelope AES-GCM roundtrip.
- Credential secret/tampered authentication-tag rejection.
- Re-encryption envelope support.
- Stream chunk parser.
- Cloudflare invalid-credential classification.
- Cloudflare incremental streaming mock.
- Unauthenticated AI config denial.
- Credential save, masked response, preference, and revoke lifecycle.
- Consent rejection and versioned consent acceptance.
- Conversation creation, owner read, cross-account read/delete/message denial, and deletion.

Existing application tests remain included in the same server test command.

## Test results

- `npm test`: 38/38 passed.
- `npm run build`: frontend production build passed.
- `git diff --check`: passed.
- Sensitive tracked-file check: no `.env`, `.ai-local-key`, or `.local-secret` is tracked.

The tests use local practice data or synthetic provider responses. No real intern or mentor data was used.

## Remaining limitations

- A real Cloudflare live credential test was not run.
- Browser automation is not installed in the repository, so frontend Stop/stream/consent behavior lacks automated browser coverage.
- The provider health/circuit-breaker and dedicated usage-attribution collections were not implemented.
- Conversation retention and automatic purge are not implemented.
- Account deletion integration cannot be completed until the application defines an account-deletion lifecycle.
- Provider-specific legal/privacy eligibility and under-18 policy remain unresolved.
- Gemini, Groq, and OpenRouter remain future work.

## Deployment considerations

- Keep `AI_ENABLED=false` until provider, consent, key backup, monitoring, and staged-rollout approval is complete.
- Store `AI_ENCRYPTION_KEY` in the host secret manager.
- Back up both the database and active encryption key.
- Configure `CLOUDFLARE_ACCOUNT_ID` and a reviewed model before enabling provider tests.
- Set a conservative `AI_DAILY_LIMIT`.
- Verify credential status is `valid` before chat.
- Do not copy or commit `server/.env` or `server/.ai-local-key`.
- Run and verify the re-encryption script before removing an old key version.

## Issues still requiring approval

1. The notice text and AI privacy/retention decision.
2. Under-18 eligibility and provider-policy approval.
3. Whether Cloudflare is approved for the actual personal data classes.
4. Retention period, backup deletion behavior, and provider-side retention disclosure.
5. Production provider key ownership: BYOK versus managed credentials.
6. Provider usage/health dashboard requirements.
7. Account-deletion policy and AI account-removal integration.
