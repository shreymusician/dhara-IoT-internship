// Orders a provider's models from strongest to lightest. Providers add and retire
// models often, so this reads the clues in each name instead of keeping a list.

// Cannot hold a chat: speech, images, search indexes, safety filters and so on.
const NOT_FOR_CHAT =
  /embed|whisper|tts|audio|image|dall-e|moderation|realtime|transcribe|guard|veo|imagen|aqa|safety|pii|retriever|rerank|translate|riva|nvclip|detector|video|calibration|starcoder|gliner|toolcall|compound|cosmos|orpheus/i;

// Billions of parameters, when the name says: "70b", "550b", "1t".
function size(id) {
  const found = id.match(/(\d+(?:\.\d+)?)([bt])(?![a-z])/i);
  if (found) return Number(found[1]) * (found[2].toLowerCase() === 't' ? 1000 : 1);
  if (/ultra|large|(^|-)pro(-|:|$)/i.test(id)) return 200;
  if (/flash|mini|lite|small|nano/i.test(id)) return 30;
  return 60;
}

const version = (id, family) => Number(id.match(new RegExp(`${family}-?(\\d+(?:\\.\\d+)?)`, 'i'))?.[1] ?? 0);
const early = (id) => (/preview|exp/i.test(id) ? 1 : 0);

function geminiScore(id) {
  if (id.startsWith('gemma')) return size(id) / 10;
  const tier = /pro/.test(id) ? 3 : /flash-lite/.test(id) ? 1 : /flash/.test(id) ? 2 : 0;
  return version(id, 'gemini') * 100 + tier * 40 - early(id) * 20;
}

const openaiScore = (id) =>
  version(id, 'gpt') * 100 - (/nano/.test(id) ? 40 : /mini/.test(id) ? 20 : 0) - (/\d{4}-\d{2}-\d{2}/.test(id) ? 5 : 0);

const RULES = {
  openai: { allowed: (id) => /^(gpt|o\d|chatgpt)/i.test(id) && !/instruct|search|codex|-pro/i.test(id), score: openaiScore },
  gemini: { allowed: (id) => /^(gemini|gemma)/i.test(id), score: geminiScore },
  // Only the free models, so that automatic switching never spends credit.
  openrouter: { allowed: (id) => id.endsWith(':free'), score: (id) => size(id) - early(id) * 10 },
  groq: { allowed: () => true, score: size },
  nvidia: { allowed: () => true, score: (id) => size(id) - early(id) * 10 },
};

export function rankModels(providerId, ids) {
  const { allowed, score } = RULES[providerId];
  return [...new Set(ids)]
    .filter((id) => id && !NOT_FOR_CHAT.test(id) && allowed(id))
    .sort((a, b) => score(b) - score(a) || a.localeCompare(b))
    .slice(0, 100);
}
