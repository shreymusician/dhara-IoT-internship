// Everyone logged in can read announcements; only admins write them.
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { Announcement } from '../models/Announcement.js';
import * as check from '../utils/http.js';

export const announcementRoutes = Router();
announcementRoutes.use(requireLogin);

announcementRoutes.get('/', requireRole('admin', 'intern'), async (req, res) => {
  const announcements = await Announcement.find()
    .sort({ createdAt: -1 })
    .limit(50)
    .select('title message createdAt')
    .lean();
  res.json({ announcements });
});

announcementRoutes.post('/', requireRole('admin'), async (req, res) => {
  const announcement = await Announcement.create({
    title: check.text(req.body?.title, 'Title', { max: 150 }),
    message: check.text(req.body?.message, 'Message', { max: 3000 }),
    createdBy: req.user._id,
  });
  res.status(201).json({ announcement });
});

announcementRoutes.delete('/:id', requireRole('admin'), async (req, res) => {
  const removed = await Announcement.findByIdAndDelete(check.objectId(req.params.id, 'Announcement'));
  if (!removed) throw new check.HttpError(404, 'Announcement not found.');
  res.json({ ok: true });
});
