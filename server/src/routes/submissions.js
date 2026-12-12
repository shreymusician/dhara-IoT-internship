// Staff (Cohort Admin and mentors) read submitted work and review it.
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { Assignment } from '../models/Assignment.js';
import { Submission } from '../models/Submission.js';
import { submissionFiles } from '../utils/fileInfo.js';
import * as check from '../utils/http.js';
import { notify } from '../utils/notify.js';
import { sendersFor } from '../utils/sender.js';

export const submissionRoutes = Router();
submissionRoutes.use(requireLogin, requireRole('admin', 'mentor'));

const STATUSES = ['submitted', 'approved', 'needs_changes'];

const withNames = (query) =>
  query.populate('intern', 'name email hasPhoto updatedAt').populate('assignment', 'title topic description dueDate');

submissionRoutes.get('/', async (req, res) => {
  const filter = STATUSES.includes(req.query.status) ? { status: req.query.status } : {};
  // Oldest first, so nobody waits too long for a review.
  const submissions = await withNames(Submission.find(filter).sort({ submittedAt: 1 })).lean();
  res.json({ submissions });
});

submissionRoutes.get('/:id', async (req, res) => {
  const submission = await withNames(Submission.findById(check.objectId(req.params.id, 'Submission'))).lean();
  if (!submission) throw new check.HttpError(404, 'Submission not found.');
  const senderFor = await sendersFor([submission.reviewedBy]);
  const files = await submissionFiles(submission.assignment?._id, submission.intern?._id);
  res.json({ submission: { ...submission, reviewer: senderFor(submission.reviewedBy) }, files });
});

submissionRoutes.patch('/:id/review', async (req, res) => {
  const id = check.objectId(req.params.id, 'Submission');
  const { status } = req.body ?? {};
  if (!['approved', 'needs_changes'].includes(status)) {
    throw new check.HttpError(400, 'Choose "approved" or "needs changes".');
  }
  const feedback = check.text(req.body.feedback, 'Feedback', {
    required: status === 'needs_changes',
    max: 3000,
  });
  const seen = new Date(req.body.submittedAt);
  if (Number.isNaN(seen.getTime())) throw new check.HttpError(400, 'Please reload the page and try again.');

  // Only update if the work is still the same version the reviewer was reading.
  const updated = await Submission.findOneAndUpdate(
    { _id: id, submittedAt: seen },
    { status, feedback, reviewedAt: new Date(), reviewedBy: req.user._id },
    { returnDocument: 'after' },
  );
  if (!updated) {
    if (!(await Submission.exists({ _id: id }))) throw new check.HttpError(404, 'Submission not found.');
    throw new check.HttpError(409, 'The intern changed this work. Reload to see the latest version.');
  }
  const work = await Assignment.findById(updated.assignment).select('title').lean();
  notify([updated.intern], {
    title: status === 'approved' ? 'Your work was approved' : 'Changes requested on your work',
    message: work?.title ?? '',
    link: `/assignments/${updated.assignment}`,
    from: req.user._id,
  });
  res.json({ submission: updated });
});
