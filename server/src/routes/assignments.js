// Assignments: admins manage them, interns read their own and submit work.
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { Assignment } from '../models/Assignment.js';
import { Submission } from '../models/Submission.js';
import { User } from '../models/User.js';
import { TOPICS } from '../topics.js';
import * as check from '../utils/http.js';
import { countStatuses, indexSubmissions, pairKey, statusOf } from '../utils/progress.js';

export const assignmentRoutes = Router();
assignmentRoutes.use(requireLogin);

const adminOnly = requireRole('admin');
const internOnly = requireRole('intern');
const anyRole = requireRole('admin', 'intern');

async function readAssignment(body) {
  const topic = check.text(body?.topic, 'Topic');
  if (!TOPICS.includes(topic)) throw new check.HttpError(400, 'Please choose a topic from the list.');
  if (!Array.isArray(body?.assignedTo) || body.assignedTo.length === 0) {
    throw new check.HttpError(400, 'Choose at least one intern.');
  }
  const ids = [...new Set(body.assignedTo.map((id) => check.objectId(id, 'Intern')))];
  const found = await User.countDocuments({ _id: { $in: ids }, role: 'intern', pending: { $ne: true } });
  if (found !== ids.length) throw new check.HttpError(400, 'One of the chosen interns does not exist.');
  return {
    title: check.text(body.title, 'Title', { max: 150 }),
    description: check.text(body.description, 'Instructions', { max: 5000 }),
    dueDate: check.date(body.dueDate, 'Due date'),
    topic,
    assignedTo: ids,
  };
}

const summary = (a) => ({
  id: String(a._id),
  title: a.title,
  topic: a.topic,
  description: a.description,
  dueDate: a.dueDate,
});

// Interns only ever see assignments that are assigned to them.
async function findForUser(id, user) {
  const filter = { _id: check.objectId(id, 'Assignment') };
  if (user.role === 'intern') filter.assignedTo = user._id;
  const assignment = await Assignment.findOne(filter).lean();
  if (!assignment) throw new check.HttpError(404, 'Assignment not found.');
  return assignment;
}

assignmentRoutes.get('/', anyRole, async (req, res) => {
  const isIntern = req.user.role === 'intern';
  const assignments = await Assignment.find(isIntern ? { assignedTo: req.user._id } : {})
    .sort({ createdAt: -1 })
    .lean();
  const submissions = await Submission.find(isIntern ? { intern: req.user._id } : {}).lean();
  const index = indexSubmissions(submissions);
  res.json({
    assignments: assignments.map((a) => {
      if (isIntern) return { ...summary(a), status: statusOf(a, index.get(pairKey(a._id, req.user.id))) };
      const statuses = a.assignedTo.map((id) => statusOf(a, index.get(pairKey(a._id, id))));
      return { ...summary(a), counts: countStatuses(statuses) };
    }),
  });
});

assignmentRoutes.post('/', adminOnly, async (req, res) => {
  const assignment = await Assignment.create({ ...(await readAssignment(req.body)), createdBy: req.user._id });
  res.status(201).json({ assignment: summary(assignment) });
});

assignmentRoutes.get('/:id', anyRole, async (req, res) => {
  const assignment = await findForUser(req.params.id, req.user);

  if (req.user.role === 'intern') {
    const submission = await Submission.findOne({ assignment: assignment._id, intern: req.user._id }).lean();
    return res.json({
      assignment: summary(assignment),
      status: statusOf(assignment, submission),
      submission,
    });
  }

  const interns = await User.find({ _id: { $in: assignment.assignedTo } }).sort({ name: 1 });
  const index = indexSubmissions(await Submission.find({ assignment: assignment._id }).lean());
  res.json({
    assignment: { ...summary(assignment), assignedTo: assignment.assignedTo.map(String) },
    interns: interns.map((i) => {
      const submission = index.get(pairKey(assignment._id, i.id));
      return {
        id: i.id,
        name: i.name,
        status: statusOf(assignment, submission),
        submissionId: submission?._id ?? null,
      };
    }),
  });
});

assignmentRoutes.patch('/:id', adminOnly, async (req, res) => {
  await findForUser(req.params.id, req.user);
  const assignment = await Assignment.findByIdAndUpdate(req.params.id, await readAssignment(req.body), {
    returnDocument: 'after',
    runValidators: true,
  });
  res.json({ assignment: summary(assignment) });
});

assignmentRoutes.delete('/:id', adminOnly, async (req, res) => {
  const assignment = await findForUser(req.params.id, req.user);
  await Submission.deleteMany({ assignment: assignment._id });
  await Assignment.deleteOne({ _id: assignment._id });
  res.json({ ok: true });
});

// An intern sends (or re-sends) their work.
assignmentRoutes.put('/:id/submission', internOnly, async (req, res) => {
  const assignment = await findForUser(req.params.id, req.user);
  const work = {
    answer: check.text(req.body?.answer, 'Your answer', { max: 10000 }),
    link: check.webLink(req.body?.link),
    submittedAt: new Date(),
  };
  const existing = await Submission.findOne({ assignment: assignment._id, intern: req.user._id });
  if (!existing) {
    const created = await Submission.create({ ...work, assignment: assignment._id, intern: req.user._id });
    return res.status(201).json({ submission: created });
  }
  if (existing.status === 'approved') {
    throw new check.HttpError(409, 'This work is already approved, so it cannot be changed.');
  }
  // Keep a record of the attempt that was reviewed.
  if (existing.status === 'needs_changes') {
    const { answer, link, status, feedback, submittedAt, reviewedAt } = existing;
    existing.history.push({ answer, link, status, feedback, submittedAt, reviewedAt });
  }
  existing.set({ ...work, status: 'submitted', feedback: '', reviewedAt: null });
  await existing.save();
  res.json({ submission: existing });
});
