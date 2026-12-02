// The AI companies a person can connect with their own key.
import { config } from '../config.js';
import { cloudflareProvider } from './cloudflareAdapter.js';
import { openaiCompatible } from './openaiCompatible.js';

// Leaves out models that cannot chat (speech, images, search indexes and so on).
const notForChat = /embed|whisper|tts|audio|image|dall-e|moderation|realtime|transcribe|guard|veo|imagen|aqa/i;

const list = [
  openaiCompatible({
    id: 'openai',
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    tokenField: 'max_completion_tokens',
    chatModels: (id) => /^(gpt|o\d|chatgpt)/i.test(id) && !notForChat.test(id),
  }),
  openaiCompatible({
    id: 'gemini',
    name: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    chatModels: (id) => /^gemini/i.test(id) && !notForChat.test(id),
  }),
  openaiCompatible({
    id: 'groq',
    name: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    chatModels: (id) => !notForChat.test(id),
  }),
  {
    ...cloudflareProvider,
    needsAccountId: true,
    // Cloudflare has no matching list, so the model set in server/.env is offered.
    async listModels(credential, signal) {
      await cloudflareProvider.generate({
        credential,
        model: config.ai.cloudflareModel,
        messages: [{ role: 'user', content: 'Reply with: OK' }],
        signal,
      });
      return [config.ai.cloudflareModel];
    },
  },
];

export const PROVIDER_IDS = list.map((provider) => provider.id);
export const providers = Object.fromEntries(list.map((provider) => [provider.id, provider]));
