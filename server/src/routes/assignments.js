// Assignments: staff (Cohort Admin and mentors) manage them, interns submit work.
// Mentors may change the assignments they created; the Cohort Admin may change any.
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { Assignment } from '../models/Assignment.js';
import { AssignmentFile } from '../models/AssignmentFile.js';
import { Submission } from '../models/Submission.js';
import { SubmissionFile } from '../models/SubmissionFile.js';
import { User } from '../models/User.js';
import { TOPICS } from '../topics.js';
import { inspect } from '../utils/files.js';
import { ensureRoom, receive, sendFile, uploadDetails } from '../utils/fileStore.js';
import * as check from '../utils/http.js';
import { notify } from '../utils/notify.js';
import { countStatuses, daysUntil, indexSubmissions, pairKey, statusOf } from '../utils/progress.js';
import { approvedInterns } from '../utils/scope.js';
import { sendersFor } from '../utils/sender.js';
import { fileInfo, submissionFiles } from '../utils/fileInfo.js';

export const assignmentRoutes = Router();
assignmentRoutes.use(requireLogin);

const staff = requireRole('admin', 'mentor');
const internOnly = requireRole('intern');
const anyRole = requireRole('admin', 'mentor', 'intern');

async function readAssignment(body) {
  const topic = check.text(body?.topic, 'Topic');
  if (!TOPICS.includes(topic)) throw new check.HttpError(400, 'Please choose a topic from the list.');
  if (!Array.isArray(body?.assignedTo) || body.assignedTo.length === 0) {
    throw new check.HttpError(400, 'Choose at least one intern.');
  }
  const ids = [...new Set(body.assignedTo.map((id) => check.objectId(id, 'Intern')))];
  const found = await User.countDocuments({ ...approvedInterns, _id: { $in: ids } });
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

// Staff may attach up to this many files to one assignment.
const MAX_FILES = 8;

// The files of one assignment, without their bytes.
const filesOf = async (assignment) =>
  (await AssignmentFile.find({ assignment }).select('-data').sort({ createdAt: 1 }).lean()).map(fileInfo);

// Interns only ever see assignments that are assigned to them.
const filterFor = (user) => (user.role === 'intern' ? { assignedTo: user._id } : {});

const canManage = (user, assignment) => user.role === 'admin' || String(assignment.createdBy) === user.id;

async function findForUser(id, user) {
  const filter = { ...filterFor(user), _id: check.objectId(id, 'Assignment') };
  const assignment = await Assignment.findOne(filter).lean();
  if (!assignment) throw new check.HttpError(404, 'Assignment not found.');
  return assignment;
}

// Finds an assignment that this staff member is allowed to change.
async function findManageable(id, user) {
  const assignment = await findForUser(id, user);
  if (!canManage(user, assignment)) {
    throw new check.HttpError(403, 'Only the Cohort Admin or its creator can change this assignment.');
  }
  return assignment;
}

assignmentRoutes.get('/', anyRole, async (req, res) => {
  const isIntern = req.user.role === 'intern';
  const [assignments, submissions] = await Promise.all([
    Assignment.find(filterFor(req.user)).sort({ createdAt: -1 }).lean(),
    Submission.find(isIntern ? { intern: req.user._id } : {}).select('assignment intern status').lean(),
  ]);
  const counted = await AssignmentFile.aggregate([
    { $match: { assignment: { $in: assignments.map((a) => a._id) } } },
    { $group: { _id: '$assignment', n: { $sum: 1 } } },
  ]);
  const fileCounts = new Map(counted.map((c) => [String(c._id), c.n]));
  const senderFor = await sendersFor(assignments.map((a) => a.createdBy));
  const index = indexSubmissions(submissions);
  res.json({
    assignments: assignments.map((a) => {
      if (isIntern) {
        const status = statusOf(a, index.get(pairKey(a._id, req.user.id)));
        return { ...summary(a), sender: senderFor(a.createdBy), fileCount: fileCounts.get(String(a._id)) ?? 0, status, daysLeft: daysUntil(a.dueDate) };
      }
      const statuses = a.assignedTo.map((id) => statusOf(a, index.get(pairKey(a._id, id))));
      return { ...summary(a), sender: senderFor(a.createdBy), fileCount: fileCounts.get(String(a._id)) ?? 0, counts: countStatuses(statuses) };
    }),
  });
});

assignmentRoutes.post('/', staff, async (req, res) => {
  const details = await readAssignment(req.body);
  const assignment = await Assignment.create({ ...details, createdBy: req.user._id });
  notify(details.assignedTo, {
    title: `New assignment: ${assignment.title}`,
    message: assignment.topic,
    link: `/assignments/${assignment.id}`,
    from: req.user._id,
  });
  res.status(201).json({ assignment: summary(assignment) });
});

assignmentRoutes.get('/:id', anyRole, async (req, res) => {
  const assignment = await findForUser(req.params.id, req.user);

  if (req.user.role === 'intern') {
    const submission = await Submission.findOne({ assignment: assignment._id, intern: req.user._id }).lean();
    const senderFor = await sendersFor([assignment.createdBy, submission?.reviewedBy]);
    return res.json({
      assignment: { ...summary(assignment), sender: senderFor(assignment.createdBy) },
      files: await filesOf(assignment._id),
      workFiles: await submissionFiles(assignment._id, req.user._id),
      status: statusOf(assignment, submission),
      // Whoever reviewed the work is shown next to their feedback.
      submission: submission && { ...submission, reviewer: senderFor(submission.reviewedBy) },
    });
  }

  const [interns, submissions] = await Promise.all([
    User.find({ _id: { $in: assignment.assignedTo } }).sort({ name: 1 }),
    Submission.find({ assignment: assignment._id }).select('assignment intern status').lean(),
  ]);
  const index = indexSubmissions(submissions);
  res.json({
    assignment: {
      ...summary(assignment),
      sender: (await sendersFor([assignment.createdBy]))(assignment.createdBy),
      assignedTo: assignment.assignedTo.map(String),
    },
    files: await filesOf(assignment._id),
    canEdit: canManage(req.user, assignment),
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
  const changes = await readAssignment(req.body);
  const assignment = await Assignment.findByIdAndUpdate(existing._id, changes, {
    returnDocument: 'after',
    runValidators: true,
  });
  res.json({ assignment: summary(assignment) });
});

assignmentRoutes.delete('/:id', staff, async (req, res) => {
  const assignment = await findManageable(req.params.id, req.user);
  await Submission.deleteMany({ assignment: assignment._id });
  await AssignmentFile.deleteMany({ assignment: assignment._id });
  await SubmissionFile.deleteMany({ assignment: assignment._id });
  await Assignment.deleteOne({ _id: assignment._id });
  res.json({ ok: true });
});

// Files for the assignment (a brief, a picture, a datasheet...). Staff who may change the
// assignment add and remove them; every assigned intern can open them.
const checkManage = async (req, res, next) => {
  req.assignment = await findManageable(req.params.id, req.user);
  next();
};

// The file's own bytes are the request body; its name travels in the "X-Resource" header.
// The body is only read once we know this person may change the assignment.
assignmentRoutes.post('/:id/files', staff, checkManage, receive, async (req, res) => {
  const found = inspect(uploadDetails(req).filename, req.body);
  if ((await AssignmentFile.countDocuments({ assignment: req.assignment._id })) >= MAX_FILES) {
    throw new check.HttpError(400, `An assignment can have up to ${MAX_FILES} files. Remove one first.`);
  }
  await ensureRoom(req.body.length);
  const file = await AssignmentFile.create({
    assignment: req.assignment._id,
    name: found.name,
    kind: found.kind,
    type: found.type,
    inline: found.inline,
    size: req.body.length,
    data: req.body,
    createdBy: req.user._id,
  });
  res.status(201).json({ file: fileInfo(file) });
});

assignmentRoutes.get('/:id/files/:fileId', anyRole, async (req, res) => {
  const assignment = await findForUser(req.params.id, req.user); // interns: only their own assignments
  const file = await AssignmentFile.findOne({
    _id: check.objectId(req.params.fileId, 'File'),
    assignment: assignment._id,
  }).select('+data');
  if (!file) throw new check.HttpError(404, 'File not found.');
  sendFile(res, file, file.data, req.query.download === '1');
});

assignmentRoutes.delete('/:id/files/:fileId', staff, checkManage, async (req, res) => {
  const gone = await AssignmentFile.deleteOne({
    _id: check.objectId(req.params.fileId, 'File'),
    assignment: req.assignment._id,
  });
  if (!gone.deletedCount) throw new check.HttpError(404, 'File not found.');
  res.json({ ok: true });
});

// Files an intern hands in with their work. Only that intern adds or removes them, and
// only until the work is approved. The intern and every staff member can open them.
const openWork = async (req, res, next) => {
  req.assignment = await findForUser(req.params.id, req.user);
  req.work = await Submission.findOne({ assignment: req.assignment._id, intern: req.user._id });
  if (req.work?.status === 'approved') {
    throw new check.HttpError(409, 'This work is already approved, so it cannot be changed.');
  }
  next();
};

// Work still waiting for review counts as a new version, so nobody approves it unseen.
const markChanged = async (work) => {
  if (work?.status !== 'submitted') return;
  work.submittedAt = new Date();
  await work.save();
};

assignmentRoutes.post('/:id/submission/files', internOnly, openWork, receive, async (req, res) => {
  const found = inspect(uploadDetails(req).filename, req.body);
  const mine = { assignment: req.assignment._id, intern: req.user._id };
  if ((await SubmissionFile.countDocuments(mine)) >= MAX_FILES) {
    throw new check.HttpError(400, `You can hand in up to ${MAX_FILES} files. Remove one first.`);
  }
  await ensureRoom(req.body.length);
  const { name, kind, type, inline } = found;
  const file = await SubmissionFile.create({ ...mine, name, kind, type, inline, size: req.body.length, data: req.body });
  await markChanged(req.work);
  res.status(201).json({ file: fileInfo(file) });
});

assignmentRoutes.get('/:id/submission/files/:fileId', anyRole, async (req, res) => {
  const assignment = await findForUser(req.params.id, req.user);
  const filter = { _id: check.objectId(req.params.fileId, 'File'), assignment: assignment._id };
  if (req.user.role === 'intern') filter.intern = req.user._id; // never another intern's work
  const file = await SubmissionFile.findOne(filter).select('+data');
  if (!file) throw new check.HttpError(404, 'File not found.');
  sendFile(res, file, file.data, req.query.download === '1');
});

assignmentRoutes.delete('/:id/submission/files/:fileId', internOnly, openWork, async (req, res) => {
  const gone = await SubmissionFile.deleteOne({
    _id: check.objectId(req.params.fileId, 'File'),
    assignment: req.assignment._id,
    intern: req.user._id,
  });
  if (!gone.deletedCount) throw new check.HttpError(404, 'File not found.');
  await markChanged(req.work);
  res.json({ ok: true });
});

// The staff member who set the assignment hears when work comes in.
const tellCreator = (assignment, intern) =>
  assignment.createdBy &&
  notify([assignment.createdBy], {
    title: `${intern.name} handed in work`,
    message: assignment.title,
    link: '/submissions',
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
    tellCreator(assignment, req.user);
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
  tellCreator(assignment, req.user);
  res.json({ submission: existing });
});
