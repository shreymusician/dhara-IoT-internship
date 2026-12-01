// Numbers for the home screen. Staff see every intern; an intern sees themselves.
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { Assignment } from '../models/Assignment.js';
import { Submission } from '../models/Submission.js';
import { User } from '../models/User.js';
import { TOPICS } from '../topics.js';
import { countStatuses, indexSubmissions, internProgress, pairKey, statusOf } from '../utils/progress.js';
import { approvedInterns } from '../utils/scope.js';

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
  // Asked at the same time: each trip to the database takes a moment.
  const [interns, assignments, submissions, requestCount, mentorCount] = await Promise.all([
    isIntern ? [req.user] : User.find({ ...approvedInterns, active: true }).sort({ name: 1 }),
    Assignment.find(isIntern ? { assignedTo: req.user._id } : {}).lean(),
    Submission.find(isIntern ? { intern: req.user._id } : {}).select('assignment intern status').lean(),
    isIntern ? 0 : User.countDocuments({ role: 'intern', pending: true, rejected: { $ne: true } }),
    role === 'admin' ? User.countDocuments({ role: 'mentor', active: true }) : 0,
  ]);
  const activeIds = new Set(interns.map((i) => i.id));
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

  if (isIntern) return res.json(body);

  body.requestCount = requestCount;
  if (role === 'admin') body.mentorCount = mentorCount;
  body.internCount = interns.length;
  body.assignmentCount = assignments.length;
  body.interns = interns.map((i) => ({
    id: i.id,
    name: i.name,
    batch: i.batch,
    // Needed to show their picture.
    hasPhoto: i.hasPhoto,
    updatedAt: i.updatedAt,
    progress: internProgress(i.id, assignments, index),
  }));
  res.json(body);
});
