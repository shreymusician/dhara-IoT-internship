// Announcements. The Cohort Admin's notes reach everyone. A mentor's notes reach
// that mentor's interns (and are visible to the Cohort Admin).
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { Announcement } from '../models/Announcement.js';
import { User } from '../models/User.js';
import * as check from '../utils/http.js';
import { canRemove } from '../utils/scope.js';

export const announcementRoutes = Router();
announcementRoutes.use(requireLogin);

const staff = requireRole('admin', 'mentor');

async function visibleFilter(user) {
  if (user.role === 'admin') return {};
  const admins = await User.find({ role: 'admin' }).distinct('_id');
  const mentor = user.role === 'mentor' ? user._id : user.mentor;
  return { createdBy: { $in: mentor ? [...admins, mentor] : admins } };
}

announcementRoutes.get('/', requireRole('admin', 'mentor', 'intern'), async (req, res) => {
  const found = await Announcement.find(await visibleFilter(req.user))
    .sort({ createdAt: -1 })
    .limit(50)
    .populate('createdBy', 'name')
    .lean();
  res.json({
    announcements: found.map(({ _id, title, message, createdAt, createdBy }) => ({
      _id,
      title,
      message,
      createdAt,
      author: createdBy?.name ?? '',
      canDelete: req.user.role !== 'intern' && canRemove(req.user, { createdBy: createdBy?._id }),
    })),
  });
});

announcementRoutes.post('/', staff, async (req, res) => {
  const announcement = await Announcement.create({
    title: check.text(req.body?.title, 'Title', { max: 150 }),
    message: check.text(req.body?.message, 'Message', { max: 3000 }),
    createdBy: req.user._id,
  });
  res.status(201).json({ announcement });
});

announcementRoutes.delete('/:id', staff, async (req, res) => {
  const found = await Announcement.findById(check.objectId(req.params.id, 'Announcement'));
  if (!found) throw new check.HttpError(404, 'Announcement not found.');
  if (!canRemove(req.user, found)) throw new check.HttpError(403, 'You can only delete your own announcements.');
  await found.deleteOne();
  res.json({ ok: true });
});
