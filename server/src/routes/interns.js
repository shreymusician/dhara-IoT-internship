// Interns. All staff can view them, deactivate them and delete them permanently;
// only the Cohort Admin sets their batch. Nobody edits their personal details.
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { Assignment } from '../models/Assignment.js';
import { DeletionRecord } from '../models/DeletionRecord.js';
import { Session } from '../models/Session.js';
import { Submission } from '../models/Submission.js';
import { User } from '../models/User.js';
import { attendanceOf } from '../utils/attendance.js';
import { toCsv } from '../utils/csv.js';
import * as check from '../utils/http.js';
import { checkPassword, hashPassword, temporaryPassword } from '../utils/passwords.js';
import { notify } from '../utils/notify.js';
import { removeIntern } from '../utils/removeIntern.js';
import { indexSubmissions, internProgress, pairKey, statusOf, today } from '../utils/progress.js';
import { approvedInterns, refusePersonalChanges } from '../utils/scope.js';
import { QuizAttempt } from '../models/QuizAttempt.js';
import { attemptsOfAll, summaryOf } from '../utils/quiz.js';
import { LoginRecord } from '../models/LoginRecord.js';
import { endRecords } from '../utils/activity.js';

export const internRoutes = Router();
internRoutes.use(requireLogin, requireRole('admin', 'mentor'));

// Only the Cohort Admin may change who is in the cohort.
const cohortAdmin = requireRole('admin');

async function findIntern(id) {
  const intern = await User.findOne({ ...approvedInterns, _id: check.objectId(id, 'Intern') });
  if (!intern) throw new check.HttpError(404, 'Intern not found.');
  return intern;
}

const optional = { required: false, max: 120 };

internRoutes.get('/', async (req, res) => {
  const [interns, assignments, submissions] = await Promise.all([
    User.find(approvedInterns),
    Assignment.find().lean(),
    Submission.find().select('assignment intern status').lean(),
  ]);
  const index = indexSubmissions(submissions);
  // The most recently approved come first. Accounts from before approvals were recorded
  // fall back to the day they were created.
  const joined = (i) => (i.approvedAt ?? i.createdAt).getTime();
  interns.sort((a, b) => joined(b) - joined(a) || a.name.localeCompare(b.name));
  res.json({
    interns: interns.map((i) => ({
      ...i.toPublic(),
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
    approvedAt: new Date(),
    mustChangePassword: true,
    passwordHash: await hashPassword(tempPassword),
  });
  res.status(201).json({ intern: intern.toPublic(), tempPassword });
});

// Progress and attendance of every intern as a spreadsheet file.
internRoutes.get('/export.csv', async (req, res) => {
  const [interns, assignments, submissions, sessions] = await Promise.all([
    User.find(approvedInterns).sort({ name: 1 }),
    Assignment.find().lean(),
    Submission.find().lean(),
    Session.find().lean(),
  ]);
  const index = indexSubmissions(submissions);
  const header = [
    'Name', 'Email', 'Phone', 'Pincode', 'City', 'State', 'Education', 'Institution', 'Batch', 'Account',
    'Assigned', 'Approved', 'Waiting for review', 'Needs changes', 'Not started', 'Overdue', 'Progress %',
    'Sessions marked', 'Sessions attended', 'Attendance %',
  ];
  const rows = interns.map((i) => {
    const p = internProgress(i.id, assignments, index);
    const a = attendanceOf(i.id, sessions);
    return [
      i.name, i.email, i.profile?.phone, i.profile?.pincode, i.profile?.city, i.profile?.state,
      i.profile?.education?.status, i.college, i.batch, i.active ? 'Active' : 'Deactivated',
      p.total, p.approved, p.submitted, p.needs_changes, p.pending, p.overdue, p.percent,
      a.marked, a.present + a.late, a.percent ?? '',
    ];
  });
  res.attachment(`dhara-intern-progress-${today()}.csv`);
  res.type('text/csv; charset=utf-8').send(toCsv([header, ...rows]));
});

// People who signed up and are waiting for a decision, oldest first.
// All staff (Cohort Admin and mentors) can see, approve and reject them.
internRoutes.get('/requests', async (req, res) => {
  const waiting = await User.find({ role: 'intern', pending: true, rejected: { $ne: true } }).sort({ createdAt: 1 });
  // One question to the database for everybody's attempts, not one per person.
  const attempts = await attemptsOfAll(waiting.map((u) => u._id));
  const requests = waiting.map((u) => ({
    ...u.toDetailed(),
    quiz: { sentAt: u.quizSentAt ?? null, ...summaryOf(attempts.get(u.id) ?? []) },
  }));
  res.json({ requests });
});

internRoutes.post('/requests/:id/approve', async (req, res) => {
  const intern = await User.findOneAndUpdate(
    { _id: check.objectId(req.params.id, 'Request'), role: 'intern', pending: true, rejected: { $ne: true } },
    { pending: false, approvedAt: new Date() },
    { returnDocument: 'after' },
  );
  if (!intern) throw new check.HttpError(404, 'Request not found.');
  notify([intern._id], { title: 'Your application was approved', message: 'Welcome to the internship!', link: '/', from: req.user._id });
  res.json({ intern: intern.toPublic() });
});

// A rejected applicant keeps a login, so they can see the decision. Their personal
// details and photo are deleted, because we no longer need them.
internRoutes.post('/requests/:id/reject', async (req, res) => {
  const rejected = await User.findOneAndUpdate(
    { _id: check.objectId(req.params.id, 'Request'), role: 'intern', pending: true, rejected: { $ne: true } },
    { rejected: true, hasPhoto: false, college: '', batch: '', $unset: { profile: 1, photo: 1 } },
  );
  if (!rejected) throw new check.HttpError(404, 'Request not found.');
  await QuizAttempt.deleteMany({ user: rejected._id });
  await LoginRecord.deleteMany({ user: rejected._id });
  res.json({ ok: true });
});

// Who permanently deleted whom, newest first. Declared before "/:id".
internRoutes.get('/deletions', cohortAdmin, async (req, res) => {
  const deletions = await DeletionRecord.find().sort({ deletedAt: -1 }).lean();
  res.json({ deletions });
});

// Clears the whole list. The interns themselves stay deleted; only the record goes.
internRoutes.delete('/deletions', cohortAdmin, async (req, res) => {
  const { deletedCount } = await DeletionRecord.deleteMany({});
  res.json({ cleared: deletedCount });
});

internRoutes.get('/:id', async (req, res) => {
  const intern = await findIntern(req.params.id);
  const [assignments, submissions, sessions, quizAttempts] = await Promise.all([
    Assignment.find({ assignedTo: intern._id }).sort({ createdAt: -1 }).lean(),
    Submission.find({ intern: intern._id }).select('assignment intern status').lean(),
    Session.find({ 'records.intern': intern._id }).lean(),
    QuizAttempt.countDocuments({ user: intern._id }),
  ]);
  const index = indexSubmissions(submissions);
  res.json({
    quizAttempts,
    intern: intern.toDetailed(),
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

// The batch is how the cohort is organised, not a personal detail.
internRoutes.patch('/:id', cohortAdmin, async (req, res) => {
  refusePersonalChanges(req.body);
  const intern = await findIntern(req.params.id);
  const { batch } = req.body ?? {};
  if (batch !== undefined) intern.batch = check.text(batch, 'Batch', optional);
  await intern.save();
  res.json({ intern: intern.toPublic() });
});

// All staff (Cohort Admin and mentors) can deactivate and reactivate an intern.
internRoutes.patch('/:id/active', async (req, res) => {
  const intern = await findIntern(req.params.id);
  const { active } = req.body ?? {};
  if (typeof active !== 'boolean') throw new check.HttpError(400, 'Active must be true or false.');
  intern.active = active;
  // Logs them out everywhere at once.
  if (!active) intern.tokenVersion += 1;
  await intern.save();
  if (!active) await endRecords({ user: intern._id }, 'deactivated');
  res.json({ intern: intern.toPublic() });
});

// Stops someone at an unlocked computer from guessing the staff member's password.
const deleteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  keyGenerator: (req) => req.user.id,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many failed attempts. Please wait 15 minutes.' },
});

// Permanent removal, for the Cohort Admin and mentors. It is checked twice: the
// intern's email must be typed, and the staff member must give their own password.
// A wrong password answers 403, because 401 would log the staff member out.
internRoutes.delete('/:id', deleteLimiter, async (req, res) => {
  const intern = await findIntern(req.params.id);
  const { confirmEmail, password } = req.body ?? {};
  if (typeof confirmEmail !== 'string' || confirmEmail.trim().toLowerCase() !== intern.email) {
    throw new check.HttpError(400, 'The email you typed does not match this intern.');
  }
  if (typeof password !== 'string' || !password || password.length > 200) {
    throw new check.HttpError(400, 'Enter your own password to confirm.');
  }
  const staff = await User.findById(req.user._id).select('+passwordHash');
  if (!(await checkPassword(password, staff.passwordHash))) {
    throw new check.HttpError(403, 'Your password is not correct.');
  }
  await removeIntern(intern);
  await DeletionRecord.updateOne(
    { intern: intern._id },
    { $setOnInsert: { internName: intern.name, byName: req.user.name, byRole: req.user.role } },
    { upsert: true },
  );
  // Only internal ids, so the server log keeps no personal details.
  console.log(`Intern ${intern.id} was permanently deleted by ${req.user.role} ${req.user.id}.`);
  res.json({ ok: true });
});
