// Profile pictures: visible to the person and to staff (mentors see interns' and applicants' photos).
// Staff pictures are also visible to every approved member, because everything staff send
// shows who sent it.
import { Router } from 'express';
import { requireLogin } from '../middleware/auth.js';
import { User } from '../models/User.js';
import * as check from '../utils/http.js';

export const photoRoutes = Router();
photoRoutes.use(requireLogin);

photoRoutes.get('/:id', async (req, res) => {
  const id = check.objectId(req.params.id, 'Photo');
  const allowed =
    req.user.id === id ||
    req.user.role === 'admin' ||
    // A mentor, only while their own account is active.
    (req.user.role === 'mentor' && req.user.active && (await User.exists({ role: 'intern', _id: id }))) ||
    // Anyone approved may see the picture of an active mentor or the Cohort Admin.
    (req.user.status() === 'approved' && (await User.exists({ _id: id, role: { $in: ['admin', 'mentor'] }, active: true })));
  if (!allowed) throw new check.HttpError(404, 'Photo not found.');
  const user = await User.findById(id).select('+photo');
  if (!user?.photo) throw new check.HttpError(404, 'Photo not found.');
  res.set('Cache-Control', 'private, no-cache').type('image/jpeg').send(user.photo);
});
