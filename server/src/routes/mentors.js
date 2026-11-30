// Cohort Admin only: view, edit and deactivate mentors.
// New mentors join through an invitation link (see invites.js).
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { User } from '../models/User.js';
import * as check from '../utils/http.js';
import { hashPassword, temporaryPassword } from '../utils/passwords.js';

export const mentorRoutes = Router();
mentorRoutes.use(requireLogin, requireRole('admin'));

async function findMentor(id) {
  const mentor = await User.findOne({ _id: check.objectId(id, 'Mentor'), role: 'mentor' });
  if (!mentor) throw new check.HttpError(404, 'Mentor not found.');
  return mentor;
}

async function freeEmail(email, exceptId) {
  await User.deleteOne({ email, role: 'intern', rejected: true });
  if (await User.exists({ email, _id: { $ne: exceptId } })) {
    throw new check.HttpError(409, 'Someone with this email already exists.');
  }
  return email;
}

mentorRoutes.get('/', async (req, res) => {
  const mentors = await User.find({ role: 'mentor' }).sort({ name: 1 });
  res.json({ mentors: mentors.map((m) => m.toDetailed()) });
});

mentorRoutes.patch('/:id', async (req, res) => {
  const mentor = await findMentor(req.params.id);
  const body = req.body ?? {};
  if (body.name !== undefined) mentor.name = check.text(body.name, 'Name', { max: 100 });
  if (body.email !== undefined) mentor.email = await freeEmail(check.email(body.email), mentor._id);
  if (body.active !== undefined) {
    if (typeof body.active !== 'boolean') throw new check.HttpError(400, 'Active must be true or false.');
    mentor.active = body.active;
    if (!body.active) mentor.tokenVersion += 1;
  }
  await mentor.save();
  res.json({ mentor: mentor.toPublic() });
});

mentorRoutes.post('/:id/reset-password', async (req, res) => {
  const mentor = await findMentor(req.params.id);
  const tempPassword = temporaryPassword();
  mentor.passwordHash = await hashPassword(tempPassword);
  mentor.mustChangePassword = true;
  mentor.tokenVersion += 1;
  await mentor.save();
  res.json({ tempPassword });
});
