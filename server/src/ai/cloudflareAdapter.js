import { config } from '../config.js';
import { decryptSecret } from '../utils/aiVault.js';
import { AIProviderError, readDetail } from './providerContract.js';

export const cloudflareProvider = {
  id: 'cloudflare',
  name: 'Cloudflare Workers AI',
  capabilities: {
    text: true,
    streaming: true,
    structuredOutput: false,
  },
  async validateCredential(credential) {
    if (!credential?.accountId && !config.ai.cloudflareAccountId) {
      throw new AIProviderError('invalid_request', 'Cloudflare account ID is required.');
    }
    try {
      decryptSecret(credential);
    } catch {
      throw new AIProviderError('authentication_failure', 'The saved Cloudflare credential could not be read.');
    }
  },
  async generate({ credential, model, messages, stream = false, signal, onDelta, maxTokens = 800, fetchImpl = fetch }) {
    await this.validateCredential(credential);
    let secret;
    try {
      secret = decryptSecret(credential);
    } catch (error) {
      throw new AIProviderError('authentication_failure', 'The saved Cloudflare credential is unavailable.');
    }
    const accountId = credential.accountId || config.ai.cloudflareAccountId;
    let response;
    try {
      response = await fetchImpl(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${encodeURI(model)}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${secret}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ messages, stream, max_tokens: maxTokens }),
          signal,
        },
      );
    } catch (error) {
      if (error?.name === 'AbortError') throw new AIProviderError('timeout', 'The provider request was cancelled.');
      throw new AIProviderError('network_failure', 'The provider could not be reached.');
    }

    const retryAfterHeader = response.headers?.get?.('retry-after');
    if (response.status === 401 || response.status === 403) {
      const said = readDetail(await response.text().catch(() => ''));
      const hint =
        response.status === 401
          ? 'Cloudflare did not accept this API token. Create an API token (not the Global API Key) from the "Workers AI" template.'
          : 'The token may be missing the Workers AI permission, or the account ID may be wrong.';
      throw new AIProviderError('authentication_failure', 'The Cloudflare credential is invalid.', {
        status: response.status,
        detail: said ? `${said}. ${hint}` : hint,
      });
    }
    if (response.status === 429) {
      const seconds = Number(retryAfterHeader);
      throw new AIProviderError('rate_limit', 'Cloudflare is rate-limited.', {
        status: response.status,
        retryAfterMs: Number.isFinite(seconds) ? seconds * 1000 : null,
      });
    }
    if (response.status >= 500) {
      throw new AIProviderError('provider_unavailable', 'Cloudflare is temporarily unavailable.', {
        status: response.status,
      });
    }

    if (stream) {
      if (!response.ok) throw new AIProviderError('invalid_request', 'Cloudflare rejected the generation request.', { status: response.status });
      if (!response.body) throw new AIProviderError('malformed_response', 'Cloudflare returned no streaming body.');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffered = '';
      let answer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffered += decoder.decode(value, { stream: true });
        const parts = buffered.split(/\r?\n/);
        buffered = parts.pop() || '';
        for (const line of parts) {
          const payload = parseStreamLine(line);
          if (payload?.response) {
            answer += payload.response;
            onDelta?.(payload.response);
          }
        }
      }
      buffered += decoder.decode();
      for (const line of buffered.split(/\r?\n/)) {
        const payload = parseStreamLine(line);
        if (payload?.response) {
          answer += payload.response;
          onDelta?.(payload.response);
        }
      }
      if (!answer.trim()) throw new AIProviderError('malformed_response', 'Cloudflare returned no answer.');
      return {
        content: answer,
        usage: null,
        usageSource: 'estimated',
        provider: 'cloudflare',
        model,
      };
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new AIProviderError('malformed_response', 'Cloudflare returned invalid JSON.');
    }
    if (!response.ok || payload.success === false) {
      throw new AIProviderError('invalid_request', 'Cloudflare rejected the generation request.', { status: response.status });
    }
    const content = payload.result?.response ?? payload.result?.text;
    if (typeof content !== 'string' || !content.trim()) {
      throw new AIProviderError('malformed_response', 'Cloudflare returned no answer.');
    }
    return {
      content: content.trim(),
      usage: payload.result?.usage ?? null,
      usageSource: payload.result?.usage ? 'provider' : 'estimated',
      provider: 'cloudflare',
      model,
    };
  },
};

export function parseStreamLine(line) {
  const trimmed = line.trim();
  if (!trimmed || trimmed === 'data: [DONE]' || trimmed === '[DONE]') return null;
  const json = trimmed.startsWith('data:') ? trimmed.slice(5).trim() : trimmed;
  if (!json) return null;
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}
