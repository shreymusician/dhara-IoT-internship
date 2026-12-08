export const AI_ERROR_CATEGORIES = [
  'authentication_failure',
  'invalid_request',
  'rate_limit',
  'quota_exhaustion',
  'provider_unavailable',
  'timeout',
  'network_failure',
  'unsupported_capability',
  'safety_refusal',
  'malformed_response',
];

export class AIProviderError extends Error {
  constructor(category, message, { status = null, retryAfterMs = null, providerCode = null, detail = '' } = {}) {
    super(message);
    // The provider's own explanation, cleaned of anything key-like (see readDetail).
    this.detail = detail;
    this.category = category;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
    this.providerCode = providerCode;
  }
}

// Pulls the provider's own explanation out of an error answer, so people are told *why* a key
// was refused. Long token-like strings are removed first, so a key can never be echoed back.
export function readDetail(text) {
  let message = '';
  try {
    const body = JSON.parse(text);
    const found = body?.error?.message ?? body?.errors?.[0]?.message ?? body?.error ?? body?.message ?? '';
    message = typeof found === 'string' ? found : '';
  } catch {
    message = '';
  }
  return message.replace(/[A-Za-z0-9_\-.]{24,}/g, '…').replace(/\s+/g, ' ').trim().slice(0, 160);
}
