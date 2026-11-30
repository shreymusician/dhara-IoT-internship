// Staff record attendance per session; interns see only their own.
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { ATTENDANCE, Session } from '../models/Session.js';
import { User } from '../models/User.js';
import { attendanceOf } from '../utils/attendance.js';
import * as check from '../utils/http.js';
import { approvedInterns } from '../utils/scope.js';

export const attendanceRoutes = Router();
attendanceRoutes.use(requireLogin);

const staff = requireRole('admin', 'mentor');
const newestFirst = { date: -1, createdAt: -1 };

// The browser sends { internId: "present" | "late" | "absent", ... }
async function readSession(body) {
  const title = check.text(body?.title, 'Session name', { max: 150 });
  const date = check.date(body?.date, 'Date');
  if (!date) throw new check.HttpError(400, 'Date is required.');
  const marks = body?.records;
  if (!marks || typeof marks !== 'object' || Array.isArray(marks) || Object.keys(marks).length === 0) {
    throw new check.HttpError(400, 'Mark at least one intern.');
  }
  const records = Object.entries(marks).map(([id, status]) => {
    if (!ATTENDANCE.includes(status)) throw new check.HttpError(400, 'Choose present, late or absent.');
    return { intern: check.objectId(id, 'Intern'), status };
  });
  const found = await User.countDocuments({ ...approvedInterns, _id: { $in: records.map((r) => r.intern) } });
  if (found !== records.length) throw new check.HttpError(400, 'One of the marked interns does not exist.');
  return { title, date, records };
}

async function findSession(id) {
  const session = await Session.findById(check.objectId(id, 'Session'));
  if (!session) throw new check.HttpError(404, 'Session not found.');
  return session;
}

attendanceRoutes.get('/', requireRole('admin', 'mentor', 'intern'), async (req, res) => {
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
  res.json({ sessions });
});

attendanceRoutes.post('/', staff, async (req, res) => {
  const session = await Session.create(await readSession(req.body));
  res.status(201).json({ session });
});

attendanceRoutes.put('/:id', staff, async (req, res) => {
  const session = await findSession(req.params.id);
  session.set(await readSession(req.body));
  await session.save();
  res.json({ session });
});

attendanceRoutes.delete('/:id', staff, async (req, res) => {
  const session = await findSession(req.params.id);
  await session.deleteOne();
  res.json({ ok: true });
});
