import { AIProviderError } from './providerContract.js';

export function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function generateWithRetry({ provider, credential, model, messages, stream, signal, onDelta, maxTokens, maxAttempts = 2 }) {
  let lastError;
  let streamed = false; // once words are on screen, trying again would repeat them
  const deliver = onDelta && ((chunk) => {
    streamed = true;
    onDelta(chunk);
  });
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await provider.generate({ credential, model, messages, stream, signal, onDelta: deliver, maxTokens });
    } catch (error) {
      lastError = error instanceof AIProviderError
        ? error
        : new AIProviderError('provider_unavailable', 'The provider failed unexpectedly.');
      if (streamed || signal?.aborted || !canRetry(lastError) || attempt === maxAttempts) break;
      const delay = lastError.retryAfterMs ?? Math.min(1000 * (2 ** (attempt - 1)), 4000);
      await wait(delay);
    }
  }
  throw lastError;
}

export function canRetry(error) {
  return ['rate_limit', 'provider_unavailable', 'timeout', 'network_failure'].includes(error.category);
}
