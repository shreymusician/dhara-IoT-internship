// Assignments: staff (Cohort Admin and mentors) manage them, interns submit work.
// A mentor sees assignments for their own interns, and may change the ones they
// created as long as every intern on it is theirs.
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { Assignment } from '../models/Assignment.js';
import { Submission } from '../models/Submission.js';
import { User } from '../models/User.js';
import { TOPICS } from '../topics.js';
import * as check from '../utils/http.js';
import { countStatuses, indexSubmissions, pairKey, statusOf } from '../utils/progress.js';
import { canSee, internFilter, visibleInternIds } from '../utils/scope.js';

export const assignmentRoutes = Router();
assignmentRoutes.use(requireLogin);

const staff = requireRole('admin', 'mentor');
const internOnly = requireRole('intern');
const anyRole = requireRole('admin', 'mentor', 'intern');

async function readAssignment(body, user) {
  const topic = check.text(body?.topic, 'Topic');
  if (!TOPICS.includes(topic)) throw new check.HttpError(400, 'Please choose a topic from the list.');
  if (!Array.isArray(body?.assignedTo) || body.assignedTo.length === 0) {
    throw new check.HttpError(400, 'Choose at least one intern.');
  }
  const ids = [...new Set(body.assignedTo.map((id) => check.objectId(id, 'Intern')))];
  // For a mentor this only counts their own interns.
  const found = await User.countDocuments({ ...internFilter(user), _id: { $in: ids } });
  if (found !== ids.length) throw new check.HttpError(400, 'One of the chosen interns is not available to you.');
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

// Which assignments this person may see.
function filterFor(user, internIds) {
  if (user.role === 'intern') return { assignedTo: user._id };
  if (user.role === 'mentor') return { $or: [{ assignedTo: { $in: [...internIds] } }, { createdBy: user._id }] };
  return {};
}

const canManage = (user, assignment, internIds) =>
  user.role === 'admin' ||
  (String(assignment.createdBy) === user.id && assignment.assignedTo.every((id) => canSee(internIds, id)));

async function findForUser(id, user, internIds) {
  const filter = { ...filterFor(user, internIds), _id: check.objectId(id, 'Assignment') };
  const assignment = await Assignment.findOne(filter).lean();
  if (!assignment) throw new check.HttpError(404, 'Assignment not found.');
  return assignment;
}

// Finds an assignment that this staff member is allowed to change.
async function findManageable(id, user) {
  const internIds = await visibleInternIds(user);
  const assignment = await findForUser(id, user, internIds);
  if (!canManage(user, assignment, internIds)) {
    throw new check.HttpError(403, 'Only the Cohort Admin can change this assignment.');
  }
  return assignment;
}

assignmentRoutes.get('/', anyRole, async (req, res) => {
  const isIntern = req.user.role === 'intern';
  const internIds = await visibleInternIds(req.user);
  const assignments = await Assignment.find(filterFor(req.user, internIds)).sort({ createdAt: -1 }).lean();
  const submissions = await Submission.find(isIntern ? { intern: req.user._id } : {}).lean();
  const index = indexSubmissions(submissions);
  res.json({
    assignments: assignments.map((a) => {
      if (isIntern) return { ...summary(a), status: statusOf(a, index.get(pairKey(a._id, req.user.id))) };
      const statuses = a.assignedTo
        .filter((id) => canSee(internIds, id))
        .map((id) => statusOf(a, index.get(pairKey(a._id, id))));
      return { ...summary(a), counts: countStatuses(statuses) };
    }),
  });
});

assignmentRoutes.post('/', staff, async (req, res) => {
  const details = await readAssignment(req.body, req.user);
  const assignment = await Assignment.create({ ...details, createdBy: req.user._id });
  res.status(201).json({ assignment: summary(assignment) });
});

assignmentRoutes.get('/:id', anyRole, async (req, res) => {
  const internIds = await visibleInternIds(req.user);
  const assignment = await findForUser(req.params.id, req.user, internIds);

  if (req.user.role === 'intern') {
    const submission = await Submission.findOne({ assignment: assignment._id, intern: req.user._id }).lean();
    return res.json({
      assignment: summary(assignment),
      status: statusOf(assignment, submission),
      submission,
    });
  }

  const shown = assignment.assignedTo.filter((id) => canSee(internIds, id));
  const interns = await User.find({ _id: { $in: shown } }).sort({ name: 1 });
  const index = indexSubmissions(await Submission.find({ assignment: assignment._id }).lean());
  res.json({
    assignment: { ...summary(assignment), assignedTo: shown.map(String) },
    canEdit: canManage(req.user, assignment, internIds),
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

assignmentRoutes.patch('/:id', staff, async (req, res) => {
  const existing = await findManageable(req.params.id, req.user);
  const changes = await readAssignment(req.body, req.user);
  const assignment = await Assignment.findByIdAndUpdate(existing._id, changes, {
    returnDocument: 'after',
    runValidators: true,
  });
  res.json({ assignment: summary(assignment) });
});

assignmentRoutes.delete('/:id', staff, async (req, res) => {
  const assignment = await findManageable(req.params.id, req.user);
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
