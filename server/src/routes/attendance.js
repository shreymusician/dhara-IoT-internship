// Staff record attendance per session; interns see only their own.
// Mentors see and mark only their own interns.
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { ATTENDANCE, Session } from '../models/Session.js';
import { User } from '../models/User.js';
import { attendanceOf } from '../utils/attendance.js';
import * as check from '../utils/http.js';
import { canSee, internFilter, visibleInternIds } from '../utils/scope.js';

export const attendanceRoutes = Router();
attendanceRoutes.use(requireLogin);

const staff = requireRole('admin', 'mentor');
const newestFirst = { date: -1, createdAt: -1 };

// The browser sends { internId: "present" | "late" | "absent", ... }
async function readSession(body, user) {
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
  const found = await User.countDocuments({ ...internFilter(user), _id: { $in: records.map((r) => r.intern) } });
  if (found !== records.length) throw new check.HttpError(400, 'One of the marked interns is not available to you.');
  return { title, date, records };
}

// A mentor may change a session only if every intern marked in it is theirs.
const canManage = (session, ids) => session.records.every((r) => canSee(ids, r.intern));

async function findManageable(id, user) {
  const session = await Session.findById(check.objectId(id, 'Session'));
  if (!session) throw new check.HttpError(404, 'Session not found.');
  if (!canManage(session, await visibleInternIds(user))) {
    throw new check.HttpError(403, 'Only the Cohort Admin can change this session.');
  }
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
  const ids = await visibleInternIds(req.user);
  const sessions = await Session.find(ids ? { 'records.intern': { $in: [...ids] } } : {})
    .sort(newestFirst)
    .lean();
  res.json({
    sessions: sessions.map((s) => ({
      ...s,
      canEdit: canManage(s, ids),
      records: s.records.filter((r) => canSee(ids, r.intern)),
    })),
  });
});

attendanceRoutes.post('/', staff, async (req, res) => {
  const session = await Session.create(await readSession(req.body, req.user));
  res.status(201).json({ session });
});

attendanceRoutes.put('/:id', staff, async (req, res) => {
  const session = await findManageable(req.params.id, req.user);
  session.set(await readSession(req.body, req.user));
  await session.save();
  res.json({ session });
});

attendanceRoutes.delete('/:id', staff, async (req, res) => {
  const session = await findManageable(req.params.id, req.user);
  await session.deleteOne();
  res.json({ ok: true });
});
