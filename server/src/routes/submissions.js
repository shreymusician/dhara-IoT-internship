// Staff read submitted work and review it. Mentors see only their own interns' work.
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { Submission } from '../models/Submission.js';
import * as check from '../utils/http.js';
import { visibleInternIds } from '../utils/scope.js';

export const submissionRoutes = Router();
submissionRoutes.use(requireLogin, requireRole('admin', 'mentor'));

const STATUSES = ['submitted', 'approved', 'needs_changes'];

const withNames = (query) =>
  query.populate('intern', 'name email').populate('assignment', 'title topic description dueDate');

// Added to every search, so a mentor can never reach another mentor's interns.
async function scopeFilter(user) {
  const ids = await visibleInternIds(user);
  return ids ? { intern: { $in: [...ids] } } : {};
}

submissionRoutes.get('/', async (req, res) => {
  const filter = await scopeFilter(req.user);
  if (STATUSES.includes(req.query.status)) filter.status = req.query.status;
  // Oldest first, so nobody waits too long for a review.
  const submissions = await withNames(Submission.find(filter).sort({ submittedAt: 1 })).lean();
  res.json({ submissions });
});

submissionRoutes.get('/:id', async (req, res) => {
  const id = check.objectId(req.params.id, 'Submission');
  const filter = { ...(await scopeFilter(req.user)), _id: id };
  const submission = await withNames(Submission.findOne(filter)).lean();
  if (!submission) throw new check.HttpError(404, 'Submission not found.');
  res.json({ submission });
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
  const scope = await scopeFilter(req.user);

  // Only update if the work is still the same version the reviewer was reading.
  const updated = await Submission.findOneAndUpdate(
    { ...scope, _id: id, submittedAt: seen },
    { status, feedback, reviewedAt: new Date(), reviewedBy: req.user._id },
    { returnDocument: 'after' },
  );
  if (!updated) {
    if (!(await Submission.exists({ ...scope, _id: id }))) throw new check.HttpError(404, 'Submission not found.');
    throw new check.HttpError(409, 'The intern changed this work. Reload to see the latest version.');
  }
  res.json({ submission: updated });
});
