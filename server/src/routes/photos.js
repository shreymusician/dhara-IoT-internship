// Profile pictures: visible to mentors and to the person themselves.
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { User } from '../models/User.js';
import * as check from '../utils/http.js';

export const photoRoutes = Router();
photoRoutes.use(requireLogin, requireRole('admin', 'intern'));

photoRoutes.get('/:id', async (req, res) => {
  const id = check.objectId(req.params.id, 'Photo');
  if (req.user.role !== 'admin' && req.user.id !== id) throw new check.HttpError(404, 'Photo not found.');
  const user = await User.findById(id).select('+photo');
  if (!user?.photo) throw new check.HttpError(404, 'Photo not found.');
  res.set('Cache-Control', 'private, no-cache').type('image/jpeg').send(user.photo);
});
