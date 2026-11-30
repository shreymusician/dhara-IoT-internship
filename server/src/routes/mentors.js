// Cohort Admin only: add, edit and deactivate mentors.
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
  const interns = await User.find({ role: 'intern', pending: { $ne: true } }).select('mentor').lean();
  res.json({
    mentors: mentors.map((m) => ({
      ...m.toPublic(),
      internCount: interns.filter((i) => String(i.mentor) === m.id).length,
    })),
  });
});

mentorRoutes.post('/', async (req, res) => {
  const name = check.text(req.body?.name, 'Name', { max: 100 });
  const email = await freeEmail(check.email(req.body?.email));
  // Shown to the Cohort Admin once; the mentor must change it at first login.
  const tempPassword = temporaryPassword();
  const mentor = await User.create({
    name,
    email,
    role: 'mentor',
    mustChangePassword: true,
    passwordHash: await hashPassword(tempPassword),
  });
  res.status(201).json({ mentor: mentor.toPublic(), tempPassword });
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
