// Answers with the best model available. When one is out of quota or fails, the
// next one is tried, until something answers.
import { AIProviderError } from './providerContract.js';
import { PROVIDER_IDS, providers } from './providers.js';
import { rankModels } from './ranking.js';

const PER_PROVIDER = 4; // the best models of each company
const MAX_ATTEMPTS = 12;
const MINUTE = 60_000;

// Models that failed recently are tried last, so people do not wait on them again.
const resting = new Map(); // key -> time when it may be tried first again

// The models to try, in order. A model the person pinned comes first.
export function buildChain(credentials, preference) {
  const chain = [];
  for (const id of PROVIDER_IDS) {
    const credential = credentials.find((c) => c.provider === id && c.status !== 'invalid' && c.models?.length);
    if (!credential) continue;
    const pinned = preference?.provider === id && credential.models.includes(preference.model) ? preference.model : null;
    // Ranked again here, so that keys saved earlier follow the current ranking.
    // Cloudflare's list is already in order.
    const ranked = id === 'cloudflare' ? credential.models : rankModels(id, credential.models);
    const models = ranked.slice(0, PER_PROVIDER);
    if (pinned && !models.includes(pinned)) models.push(pinned);
    for (const model of models) {
      const key = `${credential._id}:${credential.credentialVersion}:${model}`;
      chain.push({ provider: providers[id], credential, model, key, pinned: model === pinned });
    }
  }
  const rank = (c) => ((resting.get(c.key) ?? 0) > Date.now() ? 2 : c.pinned ? 0 : 1);
  return chain.sort((a, b) => rank(a) - rank(b)); // otherwise the order stays
}

function rest(candidate, error) {
  const time = {
    rate_limit: error.retryAfterMs ?? 5 * MINUTE,
    quota_exhaustion: error.retryAfterMs ?? 60 * MINUTE,
    invalid_request: 10 * MINUTE,
    provider_unavailable: MINUTE,
    timeout: MINUTE,
  }[error.category];
  if (time) resting.set(candidate.key, Date.now() + time);
}

// Returns the answer plus "candidate" (who answered) and "skipped" (how many
// failed first). "check" may reject an answer, so that the next model is tried.
export async function answerWithFallback({
  chain,
  messages,
  stream = false,
  signal,
  onDelta,
  maxTokens,
  check,
  onRejectedKey,
  attemptMs = 20_000, // to start answering (or to finish, when not streaming)
  totalMs = 75_000,
}) {
  const started = Date.now();
  const broken = new Set(); // companies not worth asking again for this question
  let attempts = 0;
  let last = new AIProviderError('provider_unavailable', 'No AI model is available.');

  for (const candidate of chain) {
    const { provider, credential, model } = candidate;
    if (broken.has(provider.id)) continue;
    const left = totalMs - (Date.now() - started);
    if (attempts >= MAX_ATTEMPTS || left <= 0 || signal.aborted) break;
    attempts += 1;

    const limit = new AbortController();
    let timer = setTimeout(() => limit.abort(), Math.min(attemptMs, left));
    let streamed = false;
    try {
      const result = await provider.generate({
        credential,
        model,
        messages,
        stream,
        maxTokens,
        signal: AbortSignal.any([signal, limit.signal]),
        onDelta:
          onDelta &&
          ((chunk) => {
            if (!streamed) {
              // It has started answering, so give it time to finish.
              clearTimeout(timer);
              timer = setTimeout(() => limit.abort(), 90_000);
            }
            streamed = true;
            onDelta(chunk);
          }),
      });
      if (check) check(result.content);
      resting.delete(candidate.key);
      return { ...result, candidate, skipped: attempts - 1 };
    } catch (error) {
      last = limit.signal.aborted
        ? new AIProviderError('timeout', 'The provider took too long.')
        : error instanceof AIProviderError
          ? error
          : new AIProviderError('provider_unavailable', 'The provider failed unexpectedly.');
      // Once words are on screen, another model would repeat them.
      if (streamed || signal.aborted) break;
      if (last.category === 'authentication_failure') {
        broken.add(provider.id);
        await onRejectedKey?.(credential);
      } else {
        if (last.category === 'network_failure') broken.add(provider.id);
        rest(candidate, last);
      }
    } finally {
      clearTimeout(timer);
    }
  }
  last.attempts = attempts;
  throw last;
}
