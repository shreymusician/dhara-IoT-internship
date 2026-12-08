// OpenAI, Google Gemini, OpenRouter, Groq and NVIDIA accept the same kind of
// request, so one adapter serves them all. Only the address and a few details differ.
import { decryptSecret } from '../utils/aiVault.js';
import { AIProviderError, readDetail } from './providerContract.js';
import { rankModels } from './ranking.js';

const MAX_TOKENS = 1500;

// Turns an unsuccessful answer into one of our error categories.
async function failure(name, response) {
  let status = response.status;
  const body = await response.text().catch(() => '');
  // Google answers a wrong key with 400 instead of 401.
  if (status === 400 && /api[ _]key/i.test(body)) status = 401;
  const retryAfter = Number(response.headers?.get?.('retry-after'));
  const wait = { status, retryAfterMs: retryAfter > 0 ? retryAfter * 1000 : null };
  if (status === 401) return new AIProviderError('authentication_failure', `The ${name} key is invalid.`, { status, detail: readDetail(body) });
  if (status === 402) return new AIProviderError('quota_exhaustion', `${name} has no credit left.`, wait);
  if (status === 429) return new AIProviderError('rate_limit', `${name} is rate-limited or out of quota.`, wait);
  if (status >= 500) return new AIProviderError('provider_unavailable', `${name} is unavailable.`, { status });
  // Includes 403, 404 and 410: often just this one model, so another may work.
  return new AIProviderError('invalid_request', `${name} rejected the request.`, { status, detail: readDetail(body) });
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

export function openaiCompatible({ id, name, baseUrl, tokenField = 'max_tokens', keyCheckPath, tryModels = false }) {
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

  async function generate({ credential, model, messages, stream = false, signal, onDelta, maxTokens = MAX_TOKENS }) {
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
  }

  return {
    id,
    name,
    needsAccountId: false,
    generate,
    // The chat models this key may use, strongest first.
    async listModels(credential, signal) {
      // Some providers show their model list to anyone, so the key is checked too.
      if (keyCheckPath) await request(credential, keyCheckPath, { method: 'GET', signal });
      const response = await request(credential, '/models', { method: 'GET', signal });
      const { data } = await response.json().catch(() => ({}));
      const ids = (Array.isArray(data) ? data : []).map((model) => String(model.id ?? '').replace(/^models\//, ''));
      const models = rankModels(id, ids);
      if (!models.length) throw new AIProviderError('malformed_response', `${name} listed no chat models.`);
      return tryModels ? confirm(models, (model) => generate({ credential, model, signal, maxTokens: 16, messages: [{ role: 'user', content: 'Reply with: OK' }] })) : models;
    },
  };
}

// Asks up to three models for a word. Returns the list with any that failed moved
// to the end. Used where listing the models does not prove that the key works.
export async function confirm(models, ask) {
  const failed = [];
  let last;
  for (const model of models.slice(0, 3)) {
    try {
      await ask(model);
      return [...models.filter((m) => !failed.includes(m)), ...failed];
    } catch (error) {
      if (error.category === 'authentication_failure') throw error;
      failed.push(model);
      last = error;
    }
  }
  if (last?.status === 403) throw new AIProviderError('authentication_failure', 'The key was refused.', { status: 403, detail: last.detail });
  throw last;
}
