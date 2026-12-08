// Announcements reach everyone. Staff write them and may delete their own.
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { Announcement } from '../models/Announcement.js';
import * as check from '../utils/http.js';
import { everyoneIds, pushTo } from '../utils/notify.js';
import { canRemove } from '../utils/scope.js';
import { SENDER_FIELDS, senderOf } from '../utils/sender.js';

export const announcementRoutes = Router();
announcementRoutes.use(requireLogin);

const staff = requireRole('admin', 'mentor');

announcementRoutes.get('/', requireRole('admin', 'mentor', 'intern'), async (req, res) => {
  const found = await Announcement.find()
    .sort({ createdAt: -1 })
    .limit(50)
    .populate('createdBy', SENDER_FIELDS)
    .lean();
  res.json({
    announcements: found.map(({ _id, title, message, createdAt, createdBy }) => ({
      _id,
      title,
      message,
      createdAt,
      author: createdBy?.name ?? '',
      sender: senderOf(createdBy),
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
  // Everyone else gets a push; the post itself is already in their notification list.
  everyoneIds([req.user._id])
    .then((ids) => pushTo(ids, { title: announcement.title, message: announcement.message }))
    .catch((error) => console.error('Push failed:', error.message));
  res.status(201).json({ announcement });
});

announcementRoutes.delete('/:id', staff, async (req, res) => {
  const found = await Announcement.findById(check.objectId(req.params.id, 'Announcement'));
  if (!found) throw new check.HttpError(404, 'Announcement not found.');
  if (!canRemove(req.user, found)) throw new check.HttpError(403, 'You can only delete your own announcements.');
  await found.deleteOne();
  res.json({ ok: true });
});
