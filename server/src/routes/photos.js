// Profile pictures: visible to the person, the Cohort Admin and the person's mentor.
import { Router } from 'express';
import { requireLogin } from '../middleware/auth.js';
import { User } from '../models/User.js';
import * as check from '../utils/http.js';
import { internFilter } from '../utils/scope.js';

export const photoRoutes = Router();
photoRoutes.use(requireLogin);

photoRoutes.get('/:id', async (req, res) => {
  const id = check.objectId(req.params.id, 'Photo');
  const allowed =
    req.user.id === id ||
    req.user.role === 'admin' ||
    // A mentor, only while their own account is active.
    (req.user.role === 'mentor' && req.user.active && (await User.exists({ ...internFilter(req.user), _id: id })));
  if (!allowed) throw new check.HttpError(404, 'Photo not found.');
  const user = await User.findById(id).select('+photo');
  if (!user?.photo) throw new check.HttpError(404, 'Photo not found.');
  res.set('Cache-Control', 'private, no-cache').type('image/jpeg').send(user.photo);
});
