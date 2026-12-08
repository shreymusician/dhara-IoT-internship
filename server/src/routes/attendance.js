// Meetings and attendance. Staff schedule meetings, share a short-lived check-in link when
// one is over, and can correct marks by hand. Interns see only their own attendance.
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { ATTENDANCE, Session } from '../models/Session.js';
import { User } from '../models/User.js';
import { attendanceOf } from '../utils/attendance.js';
import { LINK_MINUTES, newLink, settleIfDue } from '../utils/checkin.js';
import * as check from '../utils/http.js';
import { notify } from '../utils/notify.js';
import { approvedInterns } from '../utils/scope.js';

export const attendanceRoutes = Router();
attendanceRoutes.use(requireLogin);

const staff = requireRole('admin', 'mentor');
const newestFirst = { date: -1, time: -1, createdAt: -1 };

function readLink(value) {
  const clean = check.text(value, 'Meeting link', { required: false, max: 500 });
  if (!clean) return '';
  let url;
  try {
    url = new URL(clean);
  } catch {
    throw new check.HttpError(400, 'The meeting link must be a full web address, like https://meet.google.com/abc.');
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new check.HttpError(400, 'The meeting link must start with https://.');
  return url.href;
}

function readTime(value) {
  const clean = check.text(value, 'Time', { required: false, max: 5 });
  if (clean && !/^([01]\d|2[0-3]):[0-5]\d$/.test(clean)) throw new check.HttpError(400, 'Time must look like 14:30.');
  return clean;
}

// The meeting's own details.
function readDetails(body) {
  const date = check.date(body?.date, 'Date');
  if (!date) throw new check.HttpError(400, 'Date is required.');
  return {
    title: check.text(body?.title, 'Meeting name', { max: 150 }),
    date,
    time: readTime(body?.time),
    link: readLink(body?.link),
    note: check.text(body?.note, 'Note', { required: false, max: 500 }),
  };
}

// Optional: { internId: "present" | "late" | "absent", ... } for marking by hand.
async function readRecords(marks) {
  if (marks === undefined) return undefined;
  if (!marks || typeof marks !== 'object' || Array.isArray(marks)) throw new check.HttpError(400, 'Attendance marks are not valid.');
  const records = Object.entries(marks).map(([id, status]) => {
    if (!ATTENDANCE.includes(status)) throw new check.HttpError(400, 'Choose present, late or absent.');
    return { intern: check.objectId(id, 'Intern'), status };
  });
  const found = await User.countDocuments({ ...approvedInterns, _id: { $in: records.map((r) => r.intern) } });
  if (found !== records.length) throw new check.HttpError(400, 'One of the marked interns does not exist.');
  return records;
}

async function findSession(id) {
  const session = await Session.findById(check.objectId(id, 'Meeting'));
  if (!session) throw new check.HttpError(404, 'Meeting not found.');
  return session;
}

async function internIds() {
  return (await User.find({ ...approvedInterns, active: { $ne: false } }).select('_id').lean()).map((u) => String(u._id));
}

const when = (s) => `${s.date}${s.time ? ` at ${s.time}` : ''}`;

// What staff see: the meeting, its counts, and the state of its check-in link.
function forStaff(s) {
  const rated = s.records.filter((r) => r.rating);
  return {
    _id: s._id,
    title: s.title,
    date: s.date,
    time: s.time,
    link: s.link,
    note: s.note,
    records: s.records.map((r) => ({ intern: r.intern, status: r.status })),
    checkedIn: s.records.filter((r) => r.checkedInAt).length,
    ratings: rated.length,
    averageRating: rated.length ? Math.round((rated.reduce((sum, r) => sum + r.rating, 0) / rated.length) * 10) / 10 : null,
    linkExpiresAt: s.checkIn?.expiresAt ?? null,
    linkOpen: Boolean(s.checkIn?.expiresAt && s.checkIn.expiresAt.getTime() > Date.now()),
  };
}

attendanceRoutes.get('/', requireRole('admin', 'mentor', 'intern'), async (req, res) => {
  // A link that has run out marks the people who never checked in as absent.
  const due = await Session.find({ 'checkIn.expiresAt': { $lt: new Date() }, 'checkIn.settled': { $ne: true } });
  for (const session of due) await settleIfDue(session);

  if (req.user.role === 'intern') {
    const sessions = await Session.find({ 'records.intern': req.user._id }).sort(newestFirst).lean();
    return res.json({
      summary: attendanceOf(req.user.id, sessions),
      sessions: sessions.map((s) => ({
        _id: s._id,
        title: s.title,
        date: s.date,
        status: s.records.find((r) => String(r.intern) === req.user.id).status,
      })),
    });
  }
  const sessions = await Session.find().sort(newestFirst).lean();
  res.json({ sessions: sessions.map(forStaff) });
});

// Who gave what feedback, for one meeting.
attendanceRoutes.get('/:id/feedback', staff, async (req, res) => {
  const session = await findSession(req.params.id);
  const names = new Map((await User.find({ _id: { $in: session.records.map((r) => r.intern) } }).select('name').lean()).map((u) => [String(u._id), u.name]));
  res.json({
    feedback: session.records
      .filter((r) => r.rating)
      .map((r) => ({ name: names.get(String(r.intern)) ?? 'Former intern', rating: r.rating, feedback: r.feedback, at: r.checkedInAt }))
      .sort((a, b) => new Date(b.at) - new Date(a.at)),
  });
});

attendanceRoutes.post('/', staff, async (req, res) => {
  const details = readDetails(req.body);
  const records = (await readRecords(req.body?.records)) ?? [];
  const session = await Session.create({ ...details, records, createdBy: req.user._id });
  notify(await internIds(), { title: `Meeting: ${session.title}`, message: `Scheduled for ${when(session)}.`, link: '/agenda', from: req.user._id });
  res.status(201).json({ session: forStaff(session.toObject()) });
});

attendanceRoutes.put('/:id', staff, async (req, res) => {
  const session = await findSession(req.params.id);
  const before = `${session.date}|${session.time}|${session.link}`;
  const details = readDetails(req.body);
  const records = await readRecords(req.body?.records);
  session.set(details);
  if (records) {
    // Marks made through the link keep their rating and feedback.
    const old = new Map(session.records.map((r) => [String(r.intern), r]));
    session.records = records.map((r) => ({ ...(old.get(String(r.intern))?.toObject?.() ?? {}), ...r }));
  }
  await session.save();
  if (before !== `${session.date}|${session.time}|${session.link}`) {
    notify(await internIds(), { title: `Meeting updated: ${session.title}`, message: `Now ${when(session)}.`, link: '/agenda', from: req.user._id });
  }
  res.json({ session: forStaff(session.toObject()) });
});

// Makes a new check-in link, valid for a few minutes. The secret is shown only now.
attendanceRoutes.post('/:id/checkin-link', staff, async (req, res) => {
  const session = await findSession(req.params.id);
  const link = newLink();
  session.checkIn = { hash: link.hash, expiresAt: link.expiresAt, settled: false };
  await session.save();
  res.status(201).json({ path: `/checkin/${link.token}`, expiresAt: link.expiresAt, minutes: LINK_MINUTES });
});

attendanceRoutes.delete('/:id', staff, async (req, res) => {
  const session = await findSession(req.params.id);
  await session.deleteOne();
  res.json({ ok: true });
});
