import crypto from 'node:crypto';
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { config } from '../config.js';
import { cloudflareProvider } from '../ai/cloudflareAdapter.js';
import { selectHistory } from '../ai/history.js';
import { generateWithRetry } from '../ai/providerRouter.js';
import { AIProviderError } from '../ai/providerContract.js';
import { AIProviderCredential } from '../models/AIProviderCredential.js';
import { AIUserPreference } from '../models/AIUserPreference.js';
import { AIConversation } from '../models/AIConversation.js';
import { AIMessage } from '../models/AIMessage.js';
import { AIUsageBucket } from '../models/AIUsageBucket.js';
import { encryptSecret } from '../utils/aiVault.js';
import { HttpError, objectId, text } from '../utils/http.js';

export const aiRoutes = Router();
aiRoutes.use(requireLogin, requireRole('admin', 'mentor', 'intern'));

const NOTICE_VERSION = 'ai-notice-v1';
const MAX_MESSAGES = 50;
// The most recent messages that are looked at when choosing the AI's memory.
const HISTORY_WINDOW = 40;
const activeGenerations = new Map();
const activeConversationGenerations = new Map();

function safeCredential(record) {
  if (!record) return null;
  return {
    provider: record.provider,
    accountId: record.accountId ? '••••••••' : '',
    fingerprint: record.fingerprint,
    status: record.status,
    credentialVersion: record.credentialVersion,
    testedAt: record.testedAt,
  };
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function sse(res, event, data) {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function registerGeneration(credentialId, controller) {
  const set = activeGenerations.get(String(credentialId)) || new Set();
  set.add(controller);
  activeGenerations.set(String(credentialId), set);
  return () => {
    set.delete(controller);
    if (!set.size) activeGenerations.delete(String(credentialId));
  };
}

function abortForCredential(credentialId) {
  for (const controller of activeGenerations.get(String(credentialId)) || []) controller.abort();
}

function registerConversationGeneration(conversationId, controller) {
  const set = activeConversationGenerations.get(String(conversationId)) || new Set();
  set.add(controller);
  activeConversationGenerations.set(String(conversationId), set);
  return () => {
    set.delete(controller);
    if (!set.size) activeConversationGenerations.delete(String(conversationId));
  };
}

function abortForConversation(conversationId) {
  for (const controller of activeConversationGenerations.get(String(conversationId)) || []) controller.abort();
}

async function reserveUsage(userId, providerId) {
  const today_ = { user: userId, provider: providerId, day: today() };
  try {
    await AIUsageBucket.updateOne(today_, { $setOnInsert: { reserved: 0 } }, { upsert: true });
  } catch (error) {
    if (error.code !== 11000) throw error; // another request created it first
  }
  const bucket = await AIUsageBucket.findOneAndUpdate(
    { ...today_, reserved: { $lt: config.ai.dailyLimit } },
    { $inc: { reserved: 1 } },
    { returnDocument: 'after' },
  );
  if (!bucket) throw new HttpError(429, 'Your daily DHARA AI request limit has been reached.');
  return bucket;
}

function safeProviderError(error) {
  if (error instanceof AIProviderError) {
    const messages = {
      authentication_failure: 'The saved provider credential is invalid or revoked.',
      invalid_request: 'The provider rejected this request.',
      rate_limit: 'The provider is currently rate-limited.',
      quota_exhaustion: 'The provider quota is exhausted.',
      provider_unavailable: 'The provider is temporarily unavailable.',
      timeout: 'The provider timed out.',
      network_failure: 'The provider could not be reached.',
      unsupported_capability: 'This provider does not support the requested capability.',
      safety_refusal: 'The provider declined the request.',
      malformed_response: 'The provider returned an unreadable response.',
    };
    return { code: error.category, message: messages[error.category] || 'The provider request failed.' };
  }
  return { code: 'provider_unavailable', message: 'The provider request failed.' };
}

aiRoutes.get('/config', async (req, res) => {
  const credential = await AIProviderCredential.findOne({ user: req.user._id, provider: 'cloudflare' });
  const preference = await AIUserPreference.findOne({ user: req.user._id });
  const bucket = await AIUsageBucket.findOne({ user: req.user._id, provider: 'cloudflare', day: today() });
  res.json({
    enabled: config.ai.enabled,
    noticeVersion: NOTICE_VERSION,
    noticeAccepted: preference?.noticeVersion === NOTICE_VERSION,
    providers: [{
      id: 'cloudflare',
      name: 'Cloudflare Workers AI',
      models: [{ id: config.ai.cloudflareModel, name: config.ai.cloudflareModel }],
    }],
    credential: safeCredential(credential),
    preference: preference ? {
      provider: preference.provider,
      model: preference.model || config.ai.cloudflareModel,
    } : null,
    usage: {
      used: bucket?.reserved ?? 0,
      limit: config.ai.dailyLimit,
      day: today(),
    },
  });
});

aiRoutes.put('/credentials/cloudflare', async (req, res) => {
  const secret = text(req.body?.secret, 'API token', { max: 512 });
  const accountId = text(req.body?.accountId || config.ai.cloudflareAccountId, 'Cloudflare account ID', {
    required: false,
    max: 100,
  });
  if (!accountId) throw new HttpError(400, 'Cloudflare account ID is required.');
  const existing = await AIProviderCredential.findOne({ user: req.user._id, provider: 'cloudflare' });
  if (existing) abortForCredential(existing._id);
  const envelope = encryptSecret(secret);
  const fingerprint = `...${crypto.createHash('sha256').update(secret).digest('hex').slice(-8)}`;
  const record = await AIProviderCredential.findOneAndUpdate(
    { user: req.user._id, provider: 'cloudflare' },
    {
      ...envelope,
      accountId,
      fingerprint,
      status: 'untested',
      credentialVersion: (existing?.credentialVersion || 0) + 1,
      testedAt: null,
    },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  );
  await AIUserPreference.updateOne(
    { user: req.user._id },
    { $unset: { provider: 1, model: 1 } },
  );
  res.json({ credential: safeCredential(record) });
});

aiRoutes.post('/credentials/cloudflare/test', async (req, res) => {
  if (!config.ai.enabled) throw new HttpError(503, 'DHARA AI is not enabled yet.');
  const record = await AIProviderCredential.findOne({
    user: req.user._id,
    provider: 'cloudflare',
  }).select('+ciphertext +iv +authTag');
  if (!record) throw new HttpError(404, 'No Cloudflare credential is saved.');
  if (record.status === 'revoked') throw new HttpError(401, 'The saved provider credential is revoked.');
  await reserveUsage(req.user._id, 'cloudflare');
  const controller = new AbortController();
  const unregister = registerGeneration(record._id, controller);
  try {
    await generateWithRetry({
      provider: cloudflareProvider,
      credential: record,
      model: config.ai.cloudflareModel,
      messages: [
        { role: 'system', content: 'Reply with exactly: OK' },
        { role: 'user', content: 'Test connection.' },
      ],
      stream: false,
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]),
    });
    const current = await AIProviderCredential.findById(record._id);
    if (!current || current.credentialVersion !== record.credentialVersion) {
      throw new HttpError(409, 'The credential was replaced while this test was running.');
    }
    record.status = 'valid';
    record.testedAt = new Date();
    await record.save();
    res.json({ status: 'valid', testedAt: record.testedAt });
  } catch (error) {
    if (error instanceof AIProviderError) {
      if (['authentication_failure', 'quota_exhaustion', 'rate_limit', 'provider_unavailable'].includes(error.category)) {
        const status = error.category === 'authentication_failure'
          ? 'invalid'
          : error.category === 'quota_exhaustion'
            ? 'unavailable'
            : 'unavailable';
        await AIProviderCredential.updateOne({ _id: record._id }, { status });
      }
      throw new HttpError(error.category === 'authentication_failure' ? 401 : 502, safeProviderError(error).message);
    }
    if (error instanceof HttpError) throw error;
    throw new HttpError(502, 'The provider could not be reached.');
  } finally {
    unregister();
  }
});

aiRoutes.delete('/credentials/cloudflare', async (req, res) => {
  const existing = await AIProviderCredential.findOne({ user: req.user._id, provider: 'cloudflare' });
  if (existing) {
    abortForCredential(existing._id);
    existing.status = 'revoked';
    existing.credentialVersion += 1;
    await existing.save();
  }
  await AIProviderCredential.deleteOne({ user: req.user._id, provider: 'cloudflare' });
  await AIUserPreference.updateOne(
    { user: req.user._id },
    { $unset: { provider: 1, model: 1 } },
  );
  res.json({ ok: true });
});

aiRoutes.put('/preferences', async (req, res) => {
  if (req.body?.provider && req.body.provider !== 'cloudflare') {
    throw new HttpError(400, 'That provider is not enabled.');
  }
  if (req.body?.noticeVersion !== NOTICE_VERSION || req.body?.accepted !== true) {
    throw new HttpError(400, 'Please accept the AI notice before enabling DHARA AI.');
  }
  const model = text(req.body?.model || config.ai.cloudflareModel, 'Model', { max: 200 });
  if (model !== config.ai.cloudflareModel) throw new HttpError(400, 'That model is not enabled.');
  const preference = await AIUserPreference.findOneAndUpdate(
    { user: req.user._id },
    { provider: 'cloudflare', model, noticeVersion: NOTICE_VERSION, acceptedAt: new Date() },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  );
  res.json({ preference: { provider: preference.provider, model: preference.model } });
});

aiRoutes.get('/models', (req, res) => {
  res.json({
    provider: 'cloudflare',
    models: [{ id: config.ai.cloudflareModel, name: config.ai.cloudflareModel, streaming: true }],
  });
});

aiRoutes.get('/conversations', async (req, res) => {
  const found = await AIConversation.find({ owner: req.user._id, status: 'active' })
    .sort({ updatedAt: -1 })
    .limit(50)
    .lean();
  res.json({ conversations: found.map((item) => ({
    id: item._id,
    title: item.title,
    updatedAt: item.updatedAt,
  })) });
});

aiRoutes.post('/conversations', async (req, res) => {
  const title = text(req.body?.title || 'New conversation', 'Title', { max: 120 });
  const conversation = await AIConversation.create({ owner: req.user._id, title, mode: 'general' });
  res.status(201).json({
    conversation: { id: conversation._id, title: conversation.title, updatedAt: conversation.updatedAt },
  });
});

aiRoutes.get('/conversations/:id/messages', async (req, res) => {
  const conversation = await AIConversation.findOne({
    _id: objectId(req.params.id, 'Conversation'),
    owner: req.user._id,
    status: 'active',
  });
  if (!conversation) throw new HttpError(404, 'Conversation not found.');
  const found = await AIMessage.find({ conversation: conversation._id })
    .sort({ sequence: 1 })
    .limit(MAX_MESSAGES)
    .lean();
  res.json({
    messages: found.map((item) => ({
      id: item._id,
      role: item.role,
      content: item.content,
      state: item.state,
      provider: item.provider,
      model: item.model,
    })),
  });
});

aiRoutes.delete('/conversations/:id', async (req, res) => {
  const conversation = await AIConversation.findOne({
    _id: objectId(req.params.id, 'Conversation'),
    owner: req.user._id,
  });
  if (!conversation) throw new HttpError(404, 'Conversation not found.');
  abortForConversation(conversation._id);
  await AIMessage.deleteMany({ conversation: conversation._id });
  await conversation.deleteOne();
  res.json({ ok: true });
});

aiRoutes.post('/conversations/:id/messages', async (req, res) => {
  const conversation = await AIConversation.findOne({
    _id: objectId(req.params.id, 'Conversation'),
    owner: req.user._id,
    status: 'active',
  });
  if (!conversation) throw new HttpError(404, 'Conversation not found.');
  if (!config.ai.enabled) throw new HttpError(503, 'DHARA AI is not enabled yet.');
  const preference = await AIUserPreference.findOne({ user: req.user._id });
  if (preference?.noticeVersion !== NOTICE_VERSION) {
    throw new HttpError(403, 'Please accept the AI notice before using DHARA AI.');
  }
  const credential = await AIProviderCredential.findOne({
    user: req.user._id,
    provider: 'cloudflare',
  }).select('+ciphertext +iv +authTag');
  if (!credential) throw new HttpError(400, 'Save a Cloudflare API token first.');
  if (credential.status !== 'valid') throw new HttpError(400, 'Test a valid Cloudflare credential before chatting.');

  const content = text(req.body?.message, 'Message', { max: 4000 });
  const requestId = text(req.body?.requestId || crypto.randomUUID(), 'Request ID', { max: 100 });
  const priorAssistant = await AIMessage.findOne({ conversation: conversation._id, role: 'assistant', requestId });
  if (priorAssistant) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    sse(res, 'message.started', { messageId: priorAssistant._id });
    if (priorAssistant.state === 'complete') {
      sse(res, 'message.delta', { text: priorAssistant.content });
      sse(res, 'message.completed', { messageId: priorAssistant._id, provider: priorAssistant.provider, model: priorAssistant.model, replayed: true });
    } else {
      sse(res, 'error', { code: 'generation_interrupted', message: 'The previous generation was interrupted.' });
    }
    return res.end();
  }
  const priorUser = await AIMessage.findOne({ conversation: conversation._id, role: 'user', requestId });
  if (priorUser) throw new HttpError(409, 'This generation is already in progress.');
  const reserved = await AIConversation.findOneAndUpdate(
    { _id: conversation._id, owner: req.user._id, status: 'active' },
    { $inc: { nextSequence: 2 } },
    { returnDocument: 'after' },
  );
  if (!reserved) throw new HttpError(404, 'Conversation not found.');
  const userSequence = reserved.nextSequence - 1;
  const assistantSequence = reserved.nextSequence;
  let userMessage;
  try {
    userMessage = await AIMessage.create({
      conversation: conversation._id,
      sequence: userSequence,
      role: 'user',
      content,
      state: 'complete',
      requestId,
    });
  } catch (error) {
    if (error.code === 11000) throw new HttpError(409, 'This generation is already in progress.');
    throw error;
  }
  try {
    await reserveUsage(req.user._id, 'cloudflare');
  } catch (error) {
    await AIMessage.deleteOne({ _id: userMessage._id });
    await AIConversation.updateOne({ _id: conversation._id }, { $inc: { nextSequence: -2 } });
    throw error;
  }

  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('X-Accel-Buffering', 'no');
  sse(res, 'message.started', { messageId: userMessage._id });

  const controller = new AbortController();
  const unregister = registerGeneration(credential._id, controller);
  const unregisterConversation = registerConversationGeneration(conversation._id, controller);
  let partial = '';
  let interrupted = false;
  res.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });

  try {
    // Newest first from the database, then put back in order. Failed replies are left out.
    const recent = await AIMessage.find({ conversation: conversation._id, state: 'complete' })
      .sort({ sequence: -1 })
      .limit(HISTORY_WINDOW)
      .lean();
    const history = selectHistory(recent.reverse().map(({ role, content }) => ({ role, content })));
    const model = preference.model || config.ai.cloudflareModel;
    const result = await generateWithRetry({
      provider: cloudflareProvider,
      credential,
      model,
      messages: [
        { role: 'system', content: 'You are DHARA AI. Help with the internship clearly and honestly. Do not claim access to records that were not provided. Do not perform account, assignment, quiz, or publication actions.' },
        ...history,
      ],
      stream: true,
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]),
      onDelta: (textChunk) => {
        partial += textChunk;
        if (res.writable && !res.destroyed) sse(res, 'message.delta', { text: textChunk });
      },
    });

    const stillCurrent = await AIConversation.exists({ _id: conversation._id, owner: req.user._id, status: 'active' });
    const currentCredential = await AIProviderCredential.findById(credential._id);
    if (!stillCurrent || !currentCredential || currentCredential.credentialVersion !== credential.credentialVersion || currentCredential.status !== 'valid') {
      interrupted = true;
      throw new AIProviderError('invalid_request', 'The conversation or credential changed during generation.');
    }

    const assistantMessage = await AIMessage.create({
      conversation: conversation._id,
      sequence: assistantSequence,
      role: 'assistant',
      content: result.content,
      state: 'complete',
      provider: result.provider,
      model: result.model,
      requestId,
      usage: result.usage ? { usage: result.usage, source: result.usageSource } : { estimated: true, source: 'estimated' },
    });
    sse(res, 'message.completed', {
      messageId: assistantMessage._id,
      provider: result.provider,
      model: result.model,
      usageSource: result.usageSource,
    });
  } catch (error) {
    interrupted = controller.signal.aborted || !res.writable || res.destroyed || interrupted;
    const failure =
      error instanceof AIProviderError && !interrupted
        ? safeProviderError(error)
        : interrupted
          ? { code: 'generation_interrupted', message: 'Generation was stopped.' }
          : { code: 'provider_unavailable', message: 'The provider request failed.' };
    if (res.writable && !res.destroyed) sse(res, 'error', failure);
    try {
      if (await AIConversation.exists({ _id: conversation._id, owner: req.user._id })) {
        await AIMessage.create({
          conversation: conversation._id,
          sequence: assistantSequence,
          role: 'assistant',
          // A reply cannot be empty, so the reason is kept when nothing arrived.
          content: partial || failure.message,
          state: interrupted ? 'partial' : 'failed',
          provider: 'cloudflare',
          model: preference.model || config.ai.cloudflareModel,
          requestId,
        });
      }
      if (error instanceof AIProviderError && !interrupted) {
        if (error.category === 'authentication_failure') {
          await AIProviderCredential.updateOne({ _id: credential._id }, { status: 'invalid' });
        }
        if (['quota_exhaustion', 'rate_limit'].includes(error.category)) {
          await AIProviderCredential.updateOne({ _id: credential._id }, { status: 'unavailable' });
        }
      }
    } catch (saveError) {
      console.error('Could not save the failed AI reply:', saveError.message);
    }
  } finally {
    unregister();
    unregisterConversation();
    if (!res.writableEnded) res.end();
  }
});

aiRoutes.get('/usage', async (req, res) => {
  const bucket = await AIUsageBucket.findOne({ user: req.user._id, provider: 'cloudflare', day: today() });
  res.json({
    used: bucket?.reserved ?? 0,
    limit: config.ai.dailyLimit,
    day: today(),
  });
});
