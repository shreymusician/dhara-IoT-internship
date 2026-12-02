// The AI companies a person can connect with their own key, listed in the order
// they are tried when answering automatically. Change the order here.
import { config } from '../config.js';
import { cloudflareProvider } from './cloudflareAdapter.js';
import { confirm, openaiCompatible } from './openaiCompatible.js';

// Cloudflare's list is kept here, strongest first. The model in server/.env is
// tried as well.
const CLOUDFLARE_MODELS = [
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  '@cf/mistralai/mistral-small-3.1-24b-instruct',
  '@cf/meta/llama-3.1-8b-instruct-fp8',
];

const list = [
  openaiCompatible({ id: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', tokenField: 'max_completion_tokens' }),
  openaiCompatible({ id: 'gemini', name: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai' }),
  openaiCompatible({ id: 'openrouter', name: 'OpenRouter (free models)', baseUrl: 'https://openrouter.ai/api/v1', keyCheckPath: '/key' }),
  openaiCompatible({ id: 'groq', name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1' }),
  {
    ...cloudflareProvider,
    needsAccountId: true,
    listModels(credential, signal) {
      const models = [...new Set([...CLOUDFLARE_MODELS, config.ai.cloudflareModel])];
      return confirm(models, (model) =>
        cloudflareProvider.generate({ credential, model, signal, messages: [{ role: 'user', content: 'Reply with: OK' }] }),
      );
    },
  },
  openaiCompatible({ id: 'nvidia', name: 'NVIDIA NIM', baseUrl: 'https://integrate.api.nvidia.com/v1', tryModels: true }),
];

export const PROVIDER_IDS = list.map((provider) => provider.id);
export const providers = Object.fromEntries(list.map((provider) => [provider.id, provider]));
