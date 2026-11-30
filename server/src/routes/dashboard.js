// Numbers for the home screen. The Cohort Admin sees everyone, a mentor sees
// their own interns, and an intern sees themselves.
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { Assignment } from '../models/Assignment.js';
import { Submission } from '../models/Submission.js';
import { User } from '../models/User.js';
import { TOPICS } from '../topics.js';
import { countStatuses, indexSubmissions, internProgress, pairKey, statusOf } from '../utils/progress.js';
import { internFilter } from '../utils/scope.js';

export const dashboardRoutes = Router();
dashboardRoutes.use(requireLogin, requireRole('admin', 'mentor', 'intern'));

// Progress for each topic, counting one "piece of work" per intern per assignment.
function byTopic(pairs) {
  return TOPICS.map((topic) => ({
    topic,
    counts: countStatuses(pairs.filter((p) => p.topic === topic).map((p) => p.status)),
  })).filter((row) => row.counts.total > 0);
}

dashboardRoutes.get('/', async (req, res) => {
  const { role } = req.user;
  const isIntern = role === 'intern';
  const interns = isIntern
    ? [req.user]
    : await User.find({ ...internFilter(req.user), active: true }).sort({ name: 1 });
  const activeIds = new Set(interns.map((i) => i.id));

  let filter = {};
  if (isIntern) filter = { assignedTo: req.user._id };
  if (role === 'mentor') filter = { assignedTo: { $in: [...activeIds] } };
  const assignments = await Assignment.find(filter).lean();
  const submissions = await Submission.find(isIntern ? { intern: req.user._id } : {}).lean();
  const index = indexSubmissions(submissions);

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

  if (isIntern) {
    const mentor = req.user.mentor && (await User.findById(req.user.mentor));
    body.mentor = mentor?.active ? { name: mentor.name, email: mentor.email } : null;
    return res.json(body);
  }

  if (role === 'admin') {
    body.requestCount = await User.countDocuments({ role: 'intern', pending: true, rejected: { $ne: true } });
    body.mentorCount = await User.countDocuments({ role: 'mentor', active: true });
    body.unassignedCount = interns.filter((i) => !i.mentor).length;
  }
  body.internCount = interns.length;
  body.assignmentCount = assignments.length;
  body.interns = interns.map((i) => ({
    id: i.id,
    name: i.name,
    batch: i.batch,
    progress: internProgress(i.id, assignments, index),
  }));
  res.json(body);
});
