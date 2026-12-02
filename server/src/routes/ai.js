import crypto from 'node:crypto';
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { config } from '../config.js';
import { buildContext, visibleNames } from '../ai/context.js';
import { providers, PROVIDER_IDS } from '../ai/providers.js';
import { pseudonyms, restoreNames } from '../ai/pseudonym.js';
import { selectHistory } from '../ai/history.js';
import { answerWithFallback, buildChain } from '../ai/providerRouter.js';
import { AIProviderError } from '../ai/providerContract.js';
import { AIProviderCredential } from '../models/AIProviderCredential.js';
import { AIUserPreference } from '../models/AIUserPreference.js';
import { AIConversation } from '../models/AIConversation.js';
import { AIMessage } from '../models/AIMessage.js';
import { AIUsageBucket } from '../models/AIUsageBucket.js';
import { encryptSecret } from '../utils/aiVault.js';
import { peopleInsights } from '../utils/insights.js';
import { attemptsOf, CATEGORIES, readQuiz, summaryOf } from '../utils/quiz.js';
import { HttpError, objectId, text } from '../utils/http.js';

export const aiRoutes = Router();
aiRoutes.use(requireLogin, requireRole('admin', 'mentor', 'intern'));

// Raised when what is sent to the AI changes, so that everyone is asked again.
const NOTICE_VERSION = 'ai-notice-v3';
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
    models: record.models ?? [],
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

// One count per question (or key test), however many models it takes.
async function reserveUsage(userId) {
  const today_ = { user: userId, provider: 'any', day: today() };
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

function providerFrom(id) {
  const provider = PROVIDER_IDS.includes(id) ? providers[id] : null;
  if (!provider) throw new HttpError(404, 'That AI provider is not supported.');
  return provider;
}

const describe = ({ provider, model }) => ({ provider: provider.id, name: provider.name, model });

aiRoutes.get('/config', async (req, res) => {
  const [credentials, preference, bucket] = await Promise.all([
    AIProviderCredential.find({ user: req.user._id }),
    AIUserPreference.findOne({ user: req.user._id }),
    AIUsageBucket.findOne({ user: req.user._id, provider: 'any', day: today() }),
  ]);
  // A pin from before the current notice is forgotten: choosing is automatic now.
  const current = preference?.noticeVersion === NOTICE_VERSION ? preference : null;
  const chain = buildChain(credentials, current).map(describe);
  res.json({
    enabled: config.ai.enabled,
    noticeVersion: NOTICE_VERSION,
    noticeAccepted: Boolean(current),
    providers: PROVIDER_IDS.map((id) => ({
      id,
      name: providers[id].name,
      needsAccountId: providers[id].needsAccountId,
      credential: safeCredential(credentials.find((c) => c.provider === id)),
    })),
    // The models that will be tried, in order. "active" is the first.
    chain,
    active: chain[0] ?? null,
    pinned: current?.provider ? { provider: current.provider, model: current.model } : null,
    usage: { used: bucket?.reserved ?? 0, limit: config.ai.dailyLimit, day: today() },
  });
});

aiRoutes.put('/credentials/:provider', async (req, res) => {
  const provider = providerFrom(req.params.provider);
  const secret = text(req.body?.secret, 'API key', { max: 512 });
  let accountId = '';
  if (provider.needsAccountId) {
    accountId = text(req.body?.accountId || config.ai.cloudflareAccountId, 'Cloudflare account ID', {
      required: false,
      max: 100,
    });
    if (!accountId) throw new HttpError(400, 'Cloudflare account ID is required.');
  }
  const owner = { user: req.user._id, provider: provider.id };
  const existing = await AIProviderCredential.findOne(owner);
  if (existing) abortForCredential(existing._id);
  const record = await AIProviderCredential.findOneAndUpdate(
    owner,
    {
      ...encryptSecret(secret),
      accountId,
      models: [],
      fingerprint: `...${crypto.createHash('sha256').update(secret).digest('hex').slice(-8)}`,
      status: 'untested',
      credentialVersion: (existing?.credentialVersion || 0) + 1,
      testedAt: null,
    },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  );
  res.json({ credential: safeCredential(record) });
});

// Checks the key by asking the provider which models it may use.
aiRoutes.post('/credentials/:provider/test', async (req, res) => {
  const provider = providerFrom(req.params.provider);
  if (!config.ai.enabled) throw new HttpError(503, 'DHARA AI is not enabled yet.');
  const record = await AIProviderCredential.findOne({ user: req.user._id, provider: provider.id }).select(
    '+ciphertext +iv +authTag',
  );
  if (!record) throw new HttpError(404, `No ${provider.name} key is saved.`);
  await reserveUsage(req.user._id);
  const controller = new AbortController();
  const unregister = registerGeneration(record._id, controller);
  const unchanged = { _id: record._id, credentialVersion: record.credentialVersion };
  try {
    const models = await provider.listModels(record, AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]));
    const updated = await AIProviderCredential.findOneAndUpdate(
      unchanged,
      { status: 'valid', models, testedAt: new Date() },
      { returnDocument: 'after' },
    );
    if (!updated) throw new HttpError(409, 'The key was replaced while this test was running.');
    res.json({ status: 'valid', models, testedAt: updated.testedAt });
  } catch (error) {
    if (error instanceof HttpError) throw error;
    const invalid = error instanceof AIProviderError && error.category === 'authentication_failure';
    await AIProviderCredential.updateOne(unchanged, { status: invalid ? 'invalid' : 'unavailable' });
    // Never 401: that would tell the app that the person's own login had ended.
    throw new HttpError(invalid ? 400 : 502, safeProviderError(error).message);
  } finally {
    unregister();
  }
});

aiRoutes.delete('/credentials/:provider', async (req, res) => {
  const provider = providerFrom(req.params.provider);
  const owner = { user: req.user._id, provider: provider.id };
  const existing = await AIProviderCredential.findOne(owner);
  if (existing) abortForCredential(existing._id);
  await AIProviderCredential.deleteOne(owner);
  await AIUserPreference.updateOne({ user: req.user._id, provider: provider.id }, { provider: null, model: '' });
  res.json({ ok: true });
});

// Accepts the notice. With a provider and model, that one is tried first;
// without, the app chooses the best available by itself.
aiRoutes.put('/preferences', async (req, res) => {
  if (req.body?.noticeVersion !== NOTICE_VERSION || req.body?.accepted !== true) {
    throw new HttpError(400, 'Please accept the AI notice before using DHARA AI.');
  }
  let pinned = { provider: null, model: '' };
  if (req.body.provider) {
    const provider = providerFrom(req.body.provider);
    const record = await AIProviderCredential.findOne({ user: req.user._id, provider: provider.id });
    const model = text(req.body.model, 'Model', { max: 200 });
    if (!record?.models?.includes(model)) throw new HttpError(400, 'Test the key first, then choose one of its models.');
    pinned = { provider: provider.id, model };
  }
  const preference = await AIUserPreference.findOneAndUpdate(
    { user: req.user._id },
    { ...pinned, noticeVersion: NOTICE_VERSION, acceptedAt: new Date() },
    { upsert: true, returnDocument: 'after' },
  );
  res.json({ preference: { provider: preference.provider, model: preference.model } });
});

// Everything needed before text may be sent to a provider.
async function ready(user) {
  if (!config.ai.enabled) throw new HttpError(503, 'DHARA AI is not enabled yet.');
  if (user.role === 'intern' && summaryOf(await attemptsOf(user._id)).inProgress) {
    throw new HttpError(403, 'DHARA AI is paused while you are taking the quiz.');
  }
  const preference = await AIUserPreference.findOne({ user: user._id });
  if (preference?.noticeVersion !== NOTICE_VERSION) {
    throw new HttpError(403, 'Please accept the AI notice in the AI settings first.');
  }
  const credentials = await AIProviderCredential.find({ user: user._id }).select('+ciphertext +iv +authTag');
  const chain = buildChain(credentials, preference);
  if (!chain.length) throw new HttpError(400, 'Save and test your API key in the AI settings first.');
  return chain;
}

// Stops the request if any of the keys it may use is replaced or removed.
function watch(chain, controller) {
  const undo = [...new Set(chain.map((c) => String(c.credential._id)))].map((id) => registerGeneration(id, controller));
  return () => undo.forEach((done) => done());
}

const rejectKey = (credential) =>
  AIProviderCredential.updateOne(
    { _id: credential._id, credentialVersion: credential.credentialVersion },
    { status: 'invalid' },
  );

function explain(error) {
  const failure = safeProviderError(error);
  if (error.attempts > 1) failure.message = `None of your ${error.attempts} models could answer. ${failure.message}`;
  return failure;
}

// One complete answer (not streamed), used for drafts and summaries.
async function ask(req, system, prompt, check) {
  const chain = await ready(req.user);
  await reserveUsage(req.user._id);
  const controller = new AbortController();
  const unregister = watch(chain, controller);
  try {
    return await answerWithFallback({
      chain,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt },
      ],
      // Longer than a chat reply, so that a quiz of 15 questions is not cut off.
      maxTokens: 4000,
      check,
      onRejectedKey: rejectKey,
      attemptMs: 45_000,
      totalMs: 100_000,
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(502, error.unusable ?? explain(error).message);
  } finally {
    unregister();
  }
}

// Staff describe a quiz; the AI drafts questions. Nothing is saved: the staff
// member reads and edits them in the quiz designer first.
aiRoutes.post('/quiz-draft', requireRole('admin', 'mentor'), async (req, res) => {
  const description = text(req.body?.description, 'Description', { max: 1000 });
  const count = Math.min(15, Math.max(1, Number.parseInt(req.body?.count, 10) || 5));
  const names = await pseudonyms();
  let questions;
  // An answer that is not a proper quiz counts as a failure, so another model tries.
  const check = (answer) => {
    try {
      const json = answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1);
      questions = readQuiz({ title: 'Draft', instructions: '', minutes: 1, questions: JSON.parse(json).questions }).questions;
    } catch {
      const error = new AIProviderError('malformed_response', 'Not a usable quiz.');
      error.unusable = 'The AI reply was not a usable quiz. Try again, or describe it more simply.';
      throw error;
    }
  };
  const result = await ask(
    req,
    `You write quiz questions for applicants to DHARA's IoT and Embedded Systems Internship.
Reply with JSON only, no other text: {"questions":[{"category":"...","type":"...","prompt":"...","options":["..."],"correct":[0],"marks":1}]}
category: one of ${CATEGORIES.join(' | ')}.
type: "single" (exactly one right option), "multiple" (one or more) or "text" (written answer, with empty options and correct).
Choice questions have 2 to 6 different options; "correct" holds their positions starting at 0. marks: whole number 1 to 20.
Check every answer carefully. Do not invent facts about DHARA.`,
    `Write exactly ${count} questions. ${names.scrub(description)}`,
    check,
  );
  res.json({ questions, answeredBy: describe(result.candidate) });
});

// The Cohort Admin's written analysis of the whole cohort.
aiRoutes.post('/analysis', requireRole('admin'), async (req, res) => {
  const [{ system, names }, people] = await Promise.all([buildContext(req.user), peopleInsights()]);
  if (!people.length) throw new HttpError(400, 'There is nobody to analyse yet.');
  const result = await ask(
    req,
    system,
    `Summarise how the internship is going, using only the records.
Give: 1) a short overview, 2) interns doing well and interns who need support, with the reason,
3) how mentors are contributing, 4) three practical next steps.
Say where the data is too thin to judge. Do not rank people by login activity alone.`,
  );
  res.json({ analysis: restoreNames(result.content, names), answeredBy: describe(result.candidate) });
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
    names: visibleNames(req.user, await pseudonyms()),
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
  const chain = await ready(req.user);
  const context = await buildContext(req.user);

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
    {
      $inc: { nextSequence: 2 },
      ...(conversation.title === 'New conversation' && { title: content.slice(0, 60) }),
    },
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
    await reserveUsage(req.user._id);
  } catch (error) {
    await AIMessage.deleteOne({ _id: userMessage._id });
    await AIConversation.updateOne({ _id: conversation._id }, { $inc: { nextSequence: -2 } });
    throw error;
  }

  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('X-Accel-Buffering', 'no');
  sse(res, 'message.started', { messageId: userMessage._id, names: context.names });

  const controller = new AbortController();
  const unregister = watch(chain, controller);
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
    const result = await answerWithFallback({
      chain,
      messages: [
        { role: 'system', content: context.system },
        // Names typed into the chat are replaced too.
        ...history.map(({ role, content: said }) => ({ role, content: context.scrub(said) })),
      ],
      stream: true,
      signal: controller.signal,
      onRejectedKey: rejectKey,
      onDelta: (textChunk) => {
        partial += textChunk;
        if (res.writable && !res.destroyed) sse(res, 'message.delta', { text: textChunk });
      },
    });
    const { credential } = result.candidate;

    const stillCurrent = await AIConversation.exists({ _id: conversation._id, owner: req.user._id, status: 'active' });
    const currentCredential = await AIProviderCredential.findById(credential._id);
    if (!stillCurrent || !currentCredential || currentCredential.credentialVersion !== credential.credentialVersion || currentCredential.status === 'invalid') {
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
      skipped: result.skipped,
      usageSource: result.usageSource,
    });
  } catch (error) {
    interrupted = controller.signal.aborted || !res.writable || res.destroyed || interrupted;
    const failure =
      error instanceof AIProviderError && !interrupted
        ? explain(error)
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
          // Who was asked first; nothing, or only part of an answer, came back.
          provider: chain[0].provider.id,
          model: chain[0].model,
          requestId,
        });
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
