// Numbers for the home screen. Admins see everyone, interns see themselves.
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { Assignment } from '../models/Assignment.js';
import { Submission } from '../models/Submission.js';
import { User } from '../models/User.js';
import { TOPICS } from '../topics.js';
import { countStatuses, indexSubmissions, internProgress, pairKey, statusOf } from '../utils/progress.js';

export const dashboardRoutes = Router();
dashboardRoutes.use(requireLogin, requireRole('admin', 'intern'));

// Progress for each topic, counting one "piece of work" per intern per assignment.
function byTopic(pairs) {
  return TOPICS.map((topic) => ({
    topic,
    counts: countStatuses(pairs.filter((p) => p.topic === topic).map((p) => p.status)),
  })).filter((row) => row.counts.total > 0);
}

dashboardRoutes.get('/', async (req, res) => {
  const isIntern = req.user.role === 'intern';
  const interns = isIntern
    ? [req.user]
    : await User.find({ role: 'intern', active: true, pending: { $ne: true } }).sort({ name: 1 });
  const assignments = await Assignment.find(isIntern ? { assignedTo: req.user._id } : {}).lean();
  const submissions = await Submission.find(isIntern ? { intern: req.user._id } : {}).lean();
  const index = indexSubmissions(submissions);

  const activeIds = new Set(interns.map((i) => i.id));
  const pairs = assignments.flatMap((a) =>
    a.assignedTo
      .map(String)
      .filter((id) => activeIds.has(id))
      .map((id) => ({ topic: a.topic, status: statusOf(a, index.get(pairKey(a._id, id))) })),
  );

  const body = {
    overall: countStatuses(pairs.map((p) => p.status)),
    topics: byTopic(pairs),
  };

  if (!isIntern) {
    body.requestCount = await User.countDocuments({ role: 'intern', pending: true, rejected: { $ne: true } });
    body.internCount = interns.length;
    body.assignmentCount = assignments.length;
    body.interns = interns.map((i) => ({
      id: i.id,
      name: i.name,
      batch: i.batch,
      progress: internProgress(i.id, assignments, index),
    }));
  }
  res.json(body);
});
