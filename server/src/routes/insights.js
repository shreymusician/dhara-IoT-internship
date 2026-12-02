// Credit points and activity. Everyone sees their own; the Cohort Admin sees all.
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { peopleInsights } from '../utils/insights.js';

export const insightRoutes = Router();
insightRoutes.use(requireLogin);

const row = ({ user, role, metrics, points }) => ({
  id: user.id,
  name: user.name,
  hasPhoto: user.hasPhoto,
  updatedAt: user.updatedAt,
  role,
  metrics,
  points,
});

insightRoutes.get('/me', requireRole('intern', 'mentor'), async (req, res) => {
  const [mine] = await peopleInsights(req.user._id);
  res.json({ me: mine ? row(mine) : null });
});

insightRoutes.get('/', requireRole('admin'), async (req, res) => {
  res.json({ people: (await peopleInsights()).map(row) });
});
