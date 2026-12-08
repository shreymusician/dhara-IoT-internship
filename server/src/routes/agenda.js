// The Agenda: a calendar of your own events plus the assignment deadlines that concern you.
// Everyone (Cohort Admin, mentors and interns) sees only their own entries.
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { AGENDA_KINDS, AgendaEvent } from '../models/AgendaEvent.js';
import { Assignment } from '../models/Assignment.js';
import { Session } from '../models/Session.js';
import { Submission } from '../models/Submission.js';
import * as check from '../utils/http.js';
import { statusOf, today } from '../utils/progress.js';

export const agendaRoutes = Router();
// Only approved members: meeting links are not for applicants or deactivated accounts.
agendaRoutes.use(requireLogin, requireRole('admin', 'mentor', 'intern'));

// One person may keep this many entries, so the calendar can never grow without limit.
const MAX_EVENTS = 1000;
// A single request may cover about three months (a month grid plus its spill-over days).
const MAX_RANGE_DAYS = 100;

const present = (e) => ({
  id: String(e._id),
  title: e.title,
  kind: e.kind,
  date: e.date,
  time: e.time,
  note: e.note,
  done: e.done,
});

function readDate(value, label) {
  const clean = check.date(value, label);
  if (!clean) throw new check.HttpError(400, `${label} is required.`);
  return clean;
}

function readTime(value) {
  const clean = check.text(value, 'Time', { required: false, max: 5 });
  if (clean && !/^([01]\d|2[0-3]):[0-5]\d$/.test(clean)) throw new check.HttpError(400, 'Time must look like 14:30.');
  return clean;
}

function readKind(value) {
  const kind = check.text(value ?? 'event', 'Type', { max: 20 });
  if (!AGENDA_KINDS.includes(kind)) throw new check.HttpError(400, 'Please choose a type from the list.');
  return kind;
}

function readEvent(body) {
  return {
    title: check.text(body?.title, 'Title', { max: 120 }),
    kind: readKind(body?.kind),
    date: readDate(body?.date, 'Date'),
    time: readTime(body?.time),
    note: check.text(body?.note, 'Note', { required: false, max: 500 }),
  };
}

// Assignment deadlines in a date range. Interns see work given to them (with their own
// progress); mentors see what they created; the Cohort Admin sees every assignment.
async function deadlinesIn(user, from, to) {
  const filter = { dueDate: { $gte: from, $lte: to } };
  if (user.role === 'intern') filter.assignedTo = user._id;
  else if (user.role === 'mentor') filter.createdBy = user._id;
  const assignments = await Assignment.find(filter).sort({ dueDate: 1 }).lean();
  const mine =
    user.role === 'intern' && assignments.length
      ? await Submission.find({ intern: user._id, assignment: { $in: assignments.map((a) => a._id) } })
          .select('assignment status')
          .lean()
      : [];
  const submitted = new Map(mine.map((s) => [String(s.assignment), s]));
  return assignments.map((a) => ({
    id: String(a._id),
    title: a.title,
    topic: a.topic,
    date: a.dueDate,
    link: `/assignments/${a._id}`,
    ...(user.role === 'intern'
      ? { status: statusOf(a, submitted.get(String(a._id))) }
      : { people: a.assignedTo.length }),
  }));
}

// Scheduled meetings are shared with everyone, so they appear for every role.
async function meetingsIn(from, to) {
  const found = await Session.find({ date: { $gte: from, $lte: to } }).sort({ date: 1, time: 1 }).lean();
  return found.map((m) => ({ id: String(m._id), title: m.title, date: m.date, time: m.time, link: m.link, note: m.note }));
}

agendaRoutes.get('/', async (req, res) => {
  const from = readDate(req.query.from, 'Start date');
  const to = readDate(req.query.to, 'End date');
  const span = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  if (span < 0 || span > MAX_RANGE_DAYS) throw new check.HttpError(400, 'Please ask for a shorter range of dates.');
  const [events, deadlines, meetings] = await Promise.all([
    AgendaEvent.find({ owner: req.user._id, date: { $gte: from, $lte: to } })
      .sort({ date: 1, time: 1, createdAt: 1 })
      .lean(),
    deadlinesIn(req.user, from, to),
    meetingsIn(from, to),
  ]);
  res.json({ today: today(), events: events.map(present), deadlines, meetings });
});

// What is coming up next (for the "Next up" list), regardless of the month on screen.
agendaRoutes.get('/upcoming', async (req, res) => {
  const start = today();
  const end = new Date(Date.parse(start) + 30 * 86_400_000).toISOString().slice(0, 10);
  const [events, deadlines, meetings] = await Promise.all([
    AgendaEvent.find({ owner: req.user._id, date: { $gte: start, $lte: end }, done: false })
      .sort({ date: 1, time: 1 })
      .limit(8)
      .lean(),
    deadlinesIn(req.user, start, end),
    meetingsIn(start, end),
  ]);
  res.json({ today: start, events: events.map(present), deadlines: deadlines.slice(0, 8), meetings: meetings.slice(0, 8) });
});

agendaRoutes.post('/', async (req, res) => {
  if ((await AgendaEvent.countDocuments({ owner: req.user._id })) >= MAX_EVENTS) {
    throw new check.HttpError(400, 'Your agenda is full. Please delete some old entries first.');
  }
  const event = await AgendaEvent.create({ ...readEvent(req.body), owner: req.user._id });
  res.status(201).json({ event: present(event) });
});

async function findMine(req) {
  const found = await AgendaEvent.findOne({ _id: check.objectId(req.params.id, 'Entry'), owner: req.user._id });
  if (!found) throw new check.HttpError(404, 'Entry not found.');
  return found;
}

// Changes an entry. Sending only { done } ticks it off without touching anything else.
agendaRoutes.patch('/:id', async (req, res) => {
  const event = await findMine(req);
  const onlyDone = req.body && Object.keys(req.body).length === 1 && 'done' in req.body;
  if (onlyDone) {
    if (typeof req.body.done !== 'boolean') throw new check.HttpError(400, 'Done must be true or false.');
    event.done = req.body.done;
  } else {
    Object.assign(event, readEvent(req.body));
    if (typeof req.body.done === 'boolean') event.done = req.body.done;
  }
  await event.save();
  res.json({ event: present(event) });
});

agendaRoutes.delete('/:id', async (req, res) => {
  const event = await findMine(req);
  await event.deleteOne();
  res.json({ ok: true });
});
