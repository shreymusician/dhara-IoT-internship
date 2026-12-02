// OpenAI, Google Gemini and Groq accept the same kind of request, so one adapter
// serves all three. Only the address and a few details differ.
import { decryptSecret } from '../utils/aiVault.js';
import { AIProviderError } from './providerContract.js';

const MAX_TOKENS = 1500;

// Turns an unsuccessful answer into one of our error categories.
async function failure(name, response) {
  let status = response.status;
  // Google answers a wrong key with 400 instead of 401.
  if (status === 400 && /api[ _]key/i.test(await response.text().catch(() => ''))) status = 401;
  const retryAfter = Number(response.headers?.get?.('retry-after'));
  if (status === 401 || status === 403) {
    return new AIProviderError('authentication_failure', `The ${name} key is invalid.`, { status });
  }
  if (status === 429) {
    return new AIProviderError('rate_limit', `${name} is rate-limited or out of quota.`, {
      status,
      retryAfterMs: retryAfter > 0 ? Math.min(retryAfter * 1000, 5000) : null,
    });
  }
  if (status >= 500) return new AIProviderError('provider_unavailable', `${name} is unavailable.`, { status });
  return new AIProviderError('invalid_request', `${name} rejected the request.`, { status });
}

function parseLine(line) {
  const trimmed = line.trim();
  if (!trimmed.startsWith('data:')) return '';
  const json = trimmed.slice(5).trim();
  if (!json || json === '[DONE]') return '';
  try {
    return JSON.parse(json).choices?.[0]?.delta?.content ?? '';
  } catch {
    return '';
  }
}

export function openaiCompatible({ id, name, baseUrl, tokenField = 'max_tokens', chatModels }) {
  async function request(credential, path, options) {
    let secret;
    try {
      secret = decryptSecret(credential);
    } catch {
      throw new AIProviderError('authentication_failure', 'The saved key could not be read.');
    }
    let response;
    try {
      response = await fetch(`${baseUrl}${path}`, {
        ...options,
        headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      });
    } catch (error) {
      if (options.signal?.aborted) throw new AIProviderError('timeout', 'The request was cancelled.');
      throw new AIProviderError('network_failure', `${name} could not be reached.`);
    }
    if (!response.ok) throw await failure(name, response);
    return response;
  }

  return {
    id,
    name,
    needsAccountId: false,
    // The models this key may use, as reported by the provider itself.
    async listModels(credential, signal) {
      const response = await request(credential, '/models', { method: 'GET', signal });
      const { data } = await response.json().catch(() => ({}));
      const ids = (Array.isArray(data) ? data : [])
        .map((model) => String(model.id ?? '').replace(/^models\//, ''))
        .filter((model) => model && chatModels(model));
      if (!ids.length) throw new AIProviderError('malformed_response', `${name} listed no chat models.`);
      return [...new Set(ids)].sort().slice(0, 100);
    },
    async generate({ credential, model, messages, stream = false, signal, onDelta, maxTokens = MAX_TOKENS }) {
      const response = await request(credential, '/chat/completions', {
        method: 'POST',
        body: JSON.stringify({ model, messages, stream, [tokenField]: maxTokens }),
        signal,
      });
      let content = '';
      if (stream) {
        const reader = response.body?.getReader();
        if (!reader) throw new AIProviderError('malformed_response', `${name} returned no stream.`);
        const decoder = new TextDecoder();
        let buffered = '';
        for (;;) {
          const { done, value } = await reader.read();
          buffered += done ? `${decoder.decode()}\n` : decoder.decode(value, { stream: true });
          const lines = buffered.split('\n');
          buffered = lines.pop() ?? '';
          for (const piece of lines.map(parseLine).filter(Boolean)) {
            content += piece;
            onDelta?.(piece);
          }
          if (done) break;
        }
      } else {
        const payload = await response.json().catch(() => null);
        content = payload?.choices?.[0]?.message?.content ?? '';
      }
      if (!content.trim()) throw new AIProviderError('malformed_response', `${name} returned no answer.`);
      return { content, usage: null, usageSource: 'estimated', provider: id, model };
    },
  };
}
