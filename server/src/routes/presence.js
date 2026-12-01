// Who is online, and when the others were last here. For the Cohort Admin and mentors.
import { Router } from 'express';
import { isUserOnline } from '../live.js';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { User } from '../models/User.js';

export const presenceRoutes = Router();
presenceRoutes.use(requireLogin, requireRole('admin', 'mentor'));

presenceRoutes.get('/', async (req, res) => {
  const users = await User.find({}).select('active lastSeenAt').lean();
  const people = {};
  for (const user of users) {
    const id = String(user._id);
    const online = user.active !== false && isUserOnline(id);
    if (online || user.lastSeenAt) people[id] = { online, lastSeenAt: user.lastSeenAt ?? null };
  }
  res.json({ people });
});
