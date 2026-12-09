// The group chat: one room for every approved member. Everyone can write, attach a file and
// vote. The Cohort Admin and mentors (the "upper members") keep control: they start and close
// polls, pin or delete any message, and can lock the room so only staff can post.
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { ChatFile } from '../models/ChatFile.js';
import { ChatMessage } from '../models/ChatMessage.js';
import { ChatSetting } from '../models/ChatSetting.js';
import { inspect } from '../utils/files.js';
import { ensureRoom, receive, sendFile, uploadDetails } from '../utils/fileStore.js';
import * as check from '../utils/http.js';
import { everyoneIds, notify } from '../utils/notify.js';

export const chatRoutes = Router();
chatRoutes.use(requireLogin, requireRole('admin', 'mentor', 'intern'));

const PAGE = 60; // messages per load
const MAX_PINNED = 5;
const MAX_OPTIONS = 8;
const isStaff = (user) => user.role !== 'intern';

// Per person, so a classroom sharing one internet connection is not slowed down together.
const perPerson = (windowMs, limit, message) =>
  rateLimit({
    windowMs,
    limit,
    keyGenerator: (req) => req.user.id,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: message },
  });
const writing = perPerson(60_000, 30, 'You are sending messages too fast. Please wait a moment.');
const uploading = perPerson(10 * 60_000, 10, 'You have attached many files lately. Please wait a few minutes.');

async function isLocked() {
  return Boolean((await ChatSetting.findOne({ key: 'main' }).lean())?.locked);
}
async function mustBeAllowedToPost(user) {
  if (!isStaff(user) && (await isLocked())) {
    throw new check.HttpError(403, 'The chat is locked. Only mentors can post right now.');
  }
}

const present = (m, me) => ({
  id: String(m._id),
  authorId: String(m.author),
  authorName: m.authorName,
  authorRole: m.authorRole,
  mine: String(m.author) === me.id,
  text: m.text,
  createdAt: m.createdAt,
  pinned: Boolean(m.pinned),
  file: m.file?.name
    ? { name: m.file.name, kind: m.file.kind, size: m.file.size, inline: Boolean(m.file.inline), isImage: m.file.type?.startsWith('image/') ?? false }
    : null,
  poll: m.poll?.question
    ? {
        question: m.poll.question,
        multiple: Boolean(m.poll.multiple),
        closed: Boolean(m.poll.closed),
        // Only counts are shown, never who voted for what.
        options: m.poll.options.map((o) => ({ text: o.text, count: o.voters.length, mine: o.voters.some((v) => String(v) === me.id) })),
        total: new Set(m.poll.options.flatMap((o) => o.voters.map(String))).size,
      }
    : null,
});

// The newest messages (oldest first), or the page before the message given in ?before=.
chatRoutes.get('/', async (req, res) => {
  const filter = {};
  if (req.query.before) filter._id = { $lt: check.objectId(String(req.query.before), 'Message') };
  const found = await ChatMessage.find(filter).sort({ _id: -1 }).limit(PAGE + 1).lean();
  const hasMore = found.length > PAGE;
  const messages = found.slice(0, PAGE).reverse().map((m) => present(m, req.user));
  const pinned = req.query.before
    ? []
    : (await ChatMessage.find({ pinned: true }).sort({ updatedAt: -1 }).limit(MAX_PINNED).lean()).map((m) => present(m, req.user));
  res.json({ messages, pinned, hasMore, locked: await isLocked(), canModerate: isStaff(req.user) });
});

chatRoutes.post('/messages', writing, async (req, res) => {
  await mustBeAllowedToPost(req.user);
  const text = check.text(req.body?.text, 'Message', { max: 2000 });
  const message = await ChatMessage.create({
    author: req.user._id,
    authorName: req.user.name,
    authorRole: req.user.role,
    text,
  });
  res.status(201).json({ message: present(message, req.user) });
});

// A file. Its bytes are the request body; an optional caption travels in the X-Resource header.
const BANNED = ['zip']; // everything else the app allows for uploads is fine here
chatRoutes.post('/files', uploading, async (req, res, next) => {
  try {
    await mustBeAllowedToPost(req.user);
    next();
  } catch (error) {
    next(error);
  }
}, receive, async (req, res) => {
  const details = uploadDetails(req);
  const found = inspect(details.filename, req.body);
  if (BANNED.includes(found.ending)) throw new check.HttpError(400, 'Zip files cannot be shared in the chat.');
  await ensureRoom(req.body.length);
  const message = await ChatMessage.create({
    author: req.user._id,
    authorName: req.user.name,
    authorRole: req.user.role,
    text: check.text(details.text, 'Caption', { required: false, max: 500 }),
    file: { name: found.name, kind: found.kind, type: found.type, inline: found.inline, size: req.body.length },
  });
  try {
    await ChatFile.create({ message: message._id, data: req.body });
  } catch (error) {
    await message.deleteOne(); // never leave a message without its file
    throw error;
  }
  res.status(201).json({ message: present(message, req.user) });
});

chatRoutes.get('/files/:id', async (req, res) => {
  const message = await ChatMessage.findById(check.objectId(req.params.id, 'File'));
  if (!message?.file?.name) throw new check.HttpError(404, 'File not found.');
  const stored = await ChatFile.findOne({ message: message._id }).select('+data');
  if (!stored) throw new check.HttpError(404, 'File not found.');
  sendFile(res, message.file, stored.data, req.query.download === '1');
});

/* ---------- Polls ---------- */
const staff = requireRole('admin', 'mentor');

chatRoutes.post('/polls', staff, async (req, res) => {
  const question = check.text(req.body?.question, 'Question', { max: 200 });
  if (!Array.isArray(req.body?.options)) throw new check.HttpError(400, 'Please add the answers to choose from.');
  const options = [...new Set(req.body.options.map((o) => check.text(o, 'Answer', { max: 100 })))];
  if (options.length < 2) throw new check.HttpError(400, 'A poll needs at least two different answers.');
  if (options.length > MAX_OPTIONS) throw new check.HttpError(400, `A poll can have at most ${MAX_OPTIONS} answers.`);
  const message = await ChatMessage.create({
    author: req.user._id,
    authorName: req.user.name,
    authorRole: req.user.role,
    poll: { question, multiple: req.body.multiple === true, closed: false, options: options.map((text) => ({ text, voters: [] })) },
  });
  notify(await everyoneIds([req.user._id]), { title: 'New poll in the group chat', message: question, link: '/chat', from: req.user._id });
  res.status(201).json({ message: present(message, req.user) });
});

// Choose answers (replaces your earlier vote). An empty list takes your vote back.
chatRoutes.post('/polls/:id/vote', async (req, res) => {
  const id = check.objectId(req.params.id, 'Poll');
  const message = await ChatMessage.findById(id);
  if (!message?.poll?.question) throw new check.HttpError(404, 'Poll not found.');
  if (message.poll.closed) throw new check.HttpError(409, 'This poll is closed.');
  const picks = req.body?.options;
  if (!Array.isArray(picks) || picks.some((i) => !Number.isInteger(i) || i < 0 || i >= message.poll.options.length)) {
    throw new check.HttpError(400, 'Please choose from the answers shown.');
  }
  const chosen = [...new Set(picks)];
  if (!message.poll.multiple && chosen.length > 1) throw new check.HttpError(400, 'Choose only one answer.');
  const me = req.user._id;
  await ChatMessage.updateOne({ _id: id, 'poll.closed': false }, { $pull: { 'poll.options.$[].voters': me } });
  for (const index of chosen) {
    await ChatMessage.updateOne({ _id: id, 'poll.closed': false }, { $addToSet: { [`poll.options.${index}.voters`]: me } });
  }
  res.json({ message: present(await ChatMessage.findById(id), req.user) });
});

chatRoutes.post('/polls/:id/close', staff, async (req, res) => {
  const closed = await ChatMessage.findOneAndUpdate(
    { _id: check.objectId(req.params.id, 'Poll'), 'poll.question': { $exists: true } },
    { 'poll.closed': true },
    { returnDocument: 'after' },
  );
  if (!closed) throw new check.HttpError(404, 'Poll not found.');
  res.json({ message: present(closed, req.user) });
});

/* ---------- Moderation ---------- */
chatRoutes.patch('/messages/:id/pin', staff, async (req, res) => {
  if (typeof req.body?.pinned !== 'boolean') throw new check.HttpError(400, 'Pinned must be true or false.');
  const id = check.objectId(req.params.id, 'Message');
  if (req.body.pinned && (await ChatMessage.countDocuments({ pinned: true, _id: { $ne: id } })) >= MAX_PINNED) {
    throw new check.HttpError(409, `You can pin up to ${MAX_PINNED} messages. Unpin one first.`);
  }
  const message = await ChatMessage.findByIdAndUpdate(id, { pinned: req.body.pinned }, { returnDocument: 'after' });
  if (!message) throw new check.HttpError(404, 'Message not found.');
  res.json({ message: present(message, req.user) });
});

// Staff may remove any message; everyone may remove their own.
chatRoutes.delete('/messages/:id', async (req, res) => {
  const message = await ChatMessage.findById(check.objectId(req.params.id, 'Message'));
  if (!message) throw new check.HttpError(404, 'Message not found.');
  if (!isStaff(req.user) && String(message.author) !== req.user.id) {
    throw new check.HttpError(403, 'You can only delete your own messages.');
  }
  await ChatFile.deleteOne({ message: message._id });
  await message.deleteOne();
  res.json({ ok: true });
});

chatRoutes.put('/lock', staff, async (req, res) => {
  if (typeof req.body?.locked !== 'boolean') throw new check.HttpError(400, 'Locked must be true or false.');
  await ChatSetting.findOneAndUpdate({ key: 'main' }, { locked: req.body.locked }, { upsert: true });
  res.json({ locked: req.body.locked });
});
