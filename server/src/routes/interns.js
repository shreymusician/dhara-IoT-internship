// Interns. The Cohort Admin manages them all; mentors can view their own.
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { Assignment } from '../models/Assignment.js';
import { Session } from '../models/Session.js';
import { Submission } from '../models/Submission.js';
import { User } from '../models/User.js';
import { attendanceOf } from '../utils/attendance.js';
import { toCsv } from '../utils/csv.js';
import * as check from '../utils/http.js';
import { hashPassword, temporaryPassword } from '../utils/passwords.js';
import { indexSubmissions, internProgress, pairKey, statusOf, today } from '../utils/progress.js';
import { internFilter } from '../utils/scope.js';

export const internRoutes = Router();
internRoutes.use(requireLogin, requireRole('admin', 'mentor'));

// Only the Cohort Admin may change who is in the cohort.
const cohortAdmin = requireRole('admin');

async function findIntern(id, user) {
  const intern = await User.findOne({ ...internFilter(user), _id: check.objectId(id, 'Intern') });
  if (!intern) throw new check.HttpError(404, 'Intern not found.');
  return intern;
}

// The chosen mentor's id, or null for "no mentor yet".
async function readMentor(value) {
  if (!value) return null;
  const id = check.objectId(value, 'Mentor');
  if (!(await User.exists({ _id: id, role: 'mentor', active: true }))) {
    throw new check.HttpError(400, 'Choose an active mentor.');
  }
  return id;
}

// Looks up mentor names once, for lists.
async function mentorNames() {
  const mentors = await User.find({ role: 'mentor' }).select('name').lean();
  const names = new Map(mentors.map((m) => [String(m._id), m.name]));
  return (intern) => names.get(String(intern.mentor)) ?? '';
}

const optional = { required: false, max: 120 };

internRoutes.get('/', async (req, res) => {
  const [interns, assignments, submissions, mentorName] = await Promise.all([
    User.find(internFilter(req.user)).sort({ name: 1 }),
    Assignment.find().lean(),
    Submission.find().lean(),
    mentorNames(),
  ]);
  const index = indexSubmissions(submissions);
  res.json({
    interns: interns.map((i) => ({
      ...i.toPublic(),
      mentorName: mentorName(i),
      progress: internProgress(i.id, assignments, index),
    })),
  });
});

internRoutes.post('/', cohortAdmin, async (req, res) => {
  const details = {
    name: check.text(req.body?.name, 'Name', { max: 100 }),
    email: check.email(req.body?.email),
    college: check.text(req.body?.college, 'College', optional),
    batch: check.text(req.body?.batch, 'Batch', optional),
    mentor: await readMentor(req.body?.mentorId),
  };
  await User.deleteOne({ email: details.email, role: 'intern', rejected: true });
  if (await User.exists({ email: details.email })) {
    throw new check.HttpError(409, 'Someone with this email already exists.');
  }
  // The password is shown to the admin once; the intern must change it at first login.
  const tempPassword = temporaryPassword();
  const intern = await User.create({
    ...details,
    role: 'intern',
    mustChangePassword: true,
    passwordHash: await hashPassword(tempPassword),
  });
  res.status(201).json({ intern: intern.toPublic(), tempPassword });
});

// Progress and attendance as a spreadsheet file (a mentor gets their own interns).
internRoutes.get('/export.csv', async (req, res) => {
  const [interns, assignments, submissions, sessions, mentorName] = await Promise.all([
    User.find(internFilter(req.user)).sort({ name: 1 }),
    Assignment.find().lean(),
    Submission.find().lean(),
    Session.find().lean(),
    mentorNames(),
  ]);
  const index = indexSubmissions(submissions);
  const header = [
    'Name', 'Email', 'Phone', 'Pincode', 'City', 'State', 'Education', 'Institution', 'Batch', 'Mentor', 'Account',
    'Assigned', 'Approved', 'Waiting for review', 'Needs changes', 'Not started', 'Overdue', 'Progress %',
    'Sessions marked', 'Sessions attended', 'Attendance %',
  ];
  const rows = interns.map((i) => {
    const p = internProgress(i.id, assignments, index);
    const a = attendanceOf(i.id, sessions);
    return [
      i.name, i.email, i.profile?.phone, i.profile?.pincode, i.profile?.city, i.profile?.state,
      i.profile?.education?.status, i.college, i.batch, mentorName(i), i.active ? 'Active' : 'Deactivated',
      p.total, p.approved, p.submitted, p.needs_changes, p.pending, p.overdue, p.percent,
      a.marked, a.present + a.late, a.percent ?? '',
    ];
  });
  res.attachment(`dhara-intern-progress-${today()}.csv`);
  res.type('text/csv; charset=utf-8').send(toCsv([header, ...rows]));
});

// People who signed up and are waiting for a decision, oldest first.
internRoutes.get('/requests', cohortAdmin, async (req, res) => {
  const waiting = await User.find({ role: 'intern', pending: true, rejected: { $ne: true } }).sort({ createdAt: 1 });
  res.json({ requests: waiting.map((u) => u.toDetailed()) });
});

// Approving can assign a mentor at the same time.
internRoutes.post('/requests/:id/approve', cohortAdmin, async (req, res) => {
  const mentor = await readMentor(req.body?.mentorId);
  const intern = await User.findOneAndUpdate(
    { _id: check.objectId(req.params.id, 'Request'), role: 'intern', pending: true, rejected: { $ne: true } },
    { pending: false, mentor },
    { returnDocument: 'after' },
  );
  if (!intern) throw new check.HttpError(404, 'Request not found.');
  res.json({ intern: intern.toPublic() });
});

// A rejected applicant keeps a login, so they can see the decision. Their personal
// details and photo are deleted, because we no longer need them.
internRoutes.post('/requests/:id/reject', cohortAdmin, async (req, res) => {
  const rejected = await User.findOneAndUpdate(
    { _id: check.objectId(req.params.id, 'Request'), role: 'intern', pending: true, rejected: { $ne: true } },
    { rejected: true, hasPhoto: false, college: '', batch: '', $unset: { profile: 1, photo: 1 } },
  );
  if (!rejected) throw new check.HttpError(404, 'Request not found.');
  res.json({ ok: true });
});

internRoutes.get('/:id', async (req, res) => {
  const intern = await findIntern(req.params.id, req.user);
  const assignments = await Assignment.find({ assignedTo: intern._id }).sort({ createdAt: -1 }).lean();
  const submissions = await Submission.find({ intern: intern._id }).lean();
  const index = indexSubmissions(submissions);
  const sessions = await Session.find({ 'records.intern': intern._id }).lean();
  const mentorName = await mentorNames();
  res.json({
    intern: { ...intern.toDetailed(), mentorName: mentorName(intern) },
    attendance: attendanceOf(intern.id, sessions),
    progress: internProgress(intern.id, assignments, index),
    work: assignments.map((a) => {
      const submission = index.get(pairKey(a._id, intern.id));
      return {
        assignmentId: a._id,
        title: a.title,
        topic: a.topic,
        dueDate: a.dueDate,
        status: statusOf(a, submission),
        submissionId: submission?._id ?? null,
      };
    }),
  });
});

internRoutes.patch('/:id', cohortAdmin, async (req, res) => {
  const intern = await findIntern(req.params.id, req.user);
  const body = req.body ?? {};
  if (body.name !== undefined) intern.name = check.text(body.name, 'Name', { max: 100 });
  if (body.college !== undefined) intern.college = check.text(body.college, 'College', optional);
  if (body.batch !== undefined) intern.batch = check.text(body.batch, 'Batch', optional);
  // Only checked when it changes, so other details can be saved while a mentor is deactivated.
  if (body.mentorId !== undefined && (body.mentorId || '') !== String(intern.mentor ?? '')) {
    intern.mentor = await readMentor(body.mentorId);
  }
  if (body.email !== undefined) {
    const email = check.email(body.email);
    if (await User.exists({ email, _id: { $ne: intern._id } })) {
      throw new check.HttpError(409, 'Someone with this email already exists.');
    }
    intern.email = email;
  }
  if (body.active !== undefined) {
    if (typeof body.active !== 'boolean') throw new check.HttpError(400, 'Active must be true or false.');
    intern.active = body.active;
    if (!body.active) intern.tokenVersion += 1;
  }
  await intern.save();
  res.json({ intern: intern.toPublic() });
});

internRoutes.post('/:id/reset-password', cohortAdmin, async (req, res) => {
  const intern = await findIntern(req.params.id, req.user);
  const tempPassword = temporaryPassword();
  intern.passwordHash = await hashPassword(tempPassword);
  intern.mustChangePassword = true;
  intern.tokenVersion += 1;
  await intern.save();
  res.json({ tempPassword });
});
