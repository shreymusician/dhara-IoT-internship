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
  constructor(category, message, { status = null, retryAfterMs = null, providerCode = null } = {}) {
    super(message);
    this.category = category;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
    this.providerCode = providerCode;
  }
}
