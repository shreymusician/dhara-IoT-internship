// Login activity of interns, for the Cohort Admin and mentors.
import { Router } from 'express';
import { isOnline } from '../live.js';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { KEEP_DAYS, LoginRecord } from '../models/LoginRecord.js';
import { User } from '../models/User.js';
import * as check from '../utils/http.js';
import { approvedInterns } from '../utils/scope.js';

export const activityRoutes = Router();
activityRoutes.use(requireLogin, requireRole('admin', 'mentor'));

const MOST = 200;

function stateOf(record, now) {
  if (record.logoutAt) return 'logged_out';
  if (isOnline(String(record._id))) return 'online';
  return record.expiresAt < now ? 'expired' : 'away';
}

// ?intern=<id> shows one person only.
activityRoutes.get('/', async (req, res) => {
  const only = req.query.intern ? { _id: check.objectId(req.query.intern, 'Intern') } : {};
  const interns = await User.find({ ...approvedInterns, ...only }).sort({ name: 1 });
  const byId = new Map(interns.map((i) => [i.id, i]));
  const records = await LoginRecord.find({ user: { $in: interns.map((i) => i._id) } })
    .sort({ loginAt: -1 })
    .limit(MOST)
    .lean();
  const now = new Date();
  res.json({
    keepDays: KEEP_DAYS,
    interns: interns.map((i) => ({ id: i.id, name: i.name })),
    records: records.map((r) => {
      const intern = byId.get(String(r.user));
      const state = stateOf(r, now);
      return {
        id: String(r._id),
        intern: { id: intern.id, name: intern.name, hasPhoto: intern.hasPhoto, updatedAt: intern.updatedAt },
        loginAt: r.loginAt,
        logoutAt: r.logoutAt,
        lastSeenAt: state === 'online' ? now : r.lastSeenAt,
        endedBy: r.endedBy,
        state,
      };
    }),
  });
});
