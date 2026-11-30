// Admin only: add, view, edit and deactivate interns.
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { Assignment } from '../models/Assignment.js';
import { Submission } from '../models/Submission.js';
import { User } from '../models/User.js';
import * as check from '../utils/http.js';
import { hashPassword, temporaryPassword } from '../utils/passwords.js';
import { indexSubmissions, internProgress, pairKey, statusOf } from '../utils/progress.js';

export const internRoutes = Router();
internRoutes.use(requireLogin, requireRole('admin'));

async function findIntern(id) {
  const intern = await User.findOne({ _id: check.objectId(id, 'Intern'), role: 'intern', pending: { $ne: true } });
  if (!intern) throw new check.HttpError(404, 'Intern not found.');
  return intern;
}

const optional = { required: false, max: 120 };

internRoutes.get('/', async (req, res) => {
  const [interns, assignments, submissions] = await Promise.all([
    User.find({ role: 'intern', pending: { $ne: true } }).sort({ name: 1 }),
    Assignment.find().lean(),
    Submission.find().lean(),
  ]);
  const index = indexSubmissions(submissions);
  res.json({
    interns: interns.map((i) => ({ ...i.toPublic(), progress: internProgress(i.id, assignments, index) })),
  });
});

internRoutes.post('/', async (req, res) => {
  const details = {
    name: check.text(req.body?.name, 'Name', { max: 100 }),
    email: check.email(req.body?.email),
    college: check.text(req.body?.college, 'College', optional),
    batch: check.text(req.body?.batch, 'Batch', optional),
  };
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

// People who signed up and are waiting for a decision, oldest first.
internRoutes.get('/requests', async (req, res) => {
  const waiting = await User.find({ role: 'intern', pending: true }).sort({ createdAt: 1 });
  res.json({ requests: waiting.map((u) => u.toPublic()) });
});

internRoutes.post('/requests/:id/approve', async (req, res) => {
  const intern = await User.findOneAndUpdate(
    { _id: check.objectId(req.params.id, 'Request'), role: 'intern', pending: true },
    { pending: false },
    { returnDocument: 'after' },
  );
  if (!intern) throw new check.HttpError(404, 'Request not found.');
  res.json({ intern: intern.toPublic() });
});

// Rejecting deletes the request, so we do not keep details we do not need.
internRoutes.delete('/requests/:id', async (req, res) => {
  const removed = await User.findOneAndDelete({
    _id: check.objectId(req.params.id, 'Request'),
    role: 'intern',
    pending: true,
  });
  if (!removed) throw new check.HttpError(404, 'Request not found.');
  res.json({ ok: true });
});

internRoutes.get('/:id', async (req, res) => {
  const intern = await findIntern(req.params.id);
  const assignments = await Assignment.find({ assignedTo: intern._id }).sort({ createdAt: -1 }).lean();
  const submissions = await Submission.find({ intern: intern._id }).lean();
  const index = indexSubmissions(submissions);
  res.json({
    intern: intern.toPublic(),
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

internRoutes.patch('/:id', async (req, res) => {
  const intern = await findIntern(req.params.id);
  const body = req.body ?? {};
  if (body.name !== undefined) intern.name = check.text(body.name, 'Name', { max: 100 });
  if (body.college !== undefined) intern.college = check.text(body.college, 'College', optional);
  if (body.batch !== undefined) intern.batch = check.text(body.batch, 'Batch', optional);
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

internRoutes.post('/:id/reset-password', async (req, res) => {
  const intern = await findIntern(req.params.id);
  const tempPassword = temporaryPassword();
  intern.passwordHash = await hashPassword(tempPassword);
  intern.mustChangePassword = true;
  intern.tokenVersion += 1;
  await intern.save();
  res.json({ tempPassword });
});
