// Sign up, log in, log out, "who am I?", change password and edit your own details.
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { tellStaff } from '../live.js';
import { endSession, requireLogin, requireRole, sessionLength, sessionOf, startSession } from '../middleware/auth.js';
import { LoginRecord } from '../models/LoginRecord.js';
import { User } from '../models/User.js';
import { endRecords, openRecord } from '../utils/activity.js';
import * as check from '../utils/http.js';
import { fileTicket } from '../utils/tickets.js';
import { notify, staffIds } from '../utils/notify.js';
import { humanCheck } from '../utils/turnstile.js';
import { checkPassword, hashPassword } from '../utils/passwords.js';
import { photo as readPhoto, readDetails, readSignup } from '../utils/signup.js';

export const authRoutes = Router();

// Slows down password guessing: 10 failed tries per 15 minutes.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many failed attempts. Please wait 15 minutes.' },
});

// Used when the email is unknown, so both cases take the same time.
const dummyHash = await hashPassword('not-a-real-password');

authRoutes.post('/login', humanCheck, loginLimiter, async (req, res) => {
  const email = check.email(req.body?.email);
  const plain = check.text(req.body?.password, 'Password', { max: 200 }) && req.body.password;
  const user = await User.findOne({ email }).select('+passwordHash');
  const ok = await checkPassword(plain, user?.passwordHash ?? dummyHash);
  // Applicants can log in too: the app then shows them the status of their account.
  if (!user || !ok) throw new check.HttpError(401, 'Wrong email or password.');
  const rememberMe = req.body?.rememberMe === true;
  // Interns' logins are recorded so that staff can see them.
  const record =
    user.role === 'intern' ? await openRecord(user, new Date(Date.now() + sessionLength(rememberMe))) : null;
  startSession(res, user, rememberMe, record?.id);
  if (record) tellStaff();
  res.json({ user: user.toPublic() });
});

// Stops a script from flooding the mentor with requests.
// Generous, because a whole class may share one internet connection.
const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many sign-up attempts. Please try again later.' },
});
const MAX_WAITING = 200;

// An intern asks to join. The account cannot be used until a mentor approves it.
authRoutes.post('/signup', humanCheck, signupLimiter, async (req, res) => {
  const details = readSignup(req.body);
  const passwordHash = await hashPassword(check.password(req.body?.password));
  if ((await User.countDocuments({ pending: true, rejected: { $ne: true } })) >= MAX_WAITING) {
    throw new check.HttpError(503, 'Sign-ups are paused for now. Please contact your mentor.');
  }
  // The answer is the same whether or not the email is already registered,
  // so strangers cannot use this form to find out who is in the internship.
  // Someone whose earlier application was declined may apply again.
  await User.deleteOne({ email: details.email, role: 'intern', rejected: true });
  if (!(await User.exists({ email: details.email }))) {
    try {
      await User.create({ ...details, role: 'intern', pending: true, passwordHash });
      notify(await staffIds(), { title: 'New join request', message: details.name, link: '/interns' });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }
  res.status(202).json({ ok: true });
});

authRoutes.post('/logout', async (req, res) => {
  const session = await sessionOf(req);
  if (session?.payload.sid) {
    await endRecords({ _id: session.payload.sid }, 'logout');
    tellStaff();
  }
  endSession(res);
  res.json({ ok: true });
});

authRoutes.get('/me', requireLogin, (req, res) => {
  res.json({ user: req.user.toPublic() });
});

// Slows down anyone guessing the password through the account page.
const profileLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many failed attempts. Please wait 15 minutes.' },
});

const everyone = requireRole('admin', 'mentor', 'intern');

// A short-lived pass for the file links on the page (see utils/tickets.js).
authRoutes.get('/file-ticket', requireLogin, everyone, (req, res) => {
  res.json({ ticket: fileTicket(req.user) });
});

// Your own account with all its details.
authRoutes.get('/profile', requireLogin, everyone, (req, res) => {
  res.json({ user: req.user.toDetailed() });
});

// Everyone edits their own name, email and picture. Interns and mentors can also
// edit their personal details. The account is always the logged-in one, and
// things like role, batch or approval can never be changed here.
authRoutes.patch('/profile', requireLogin, everyone, profileLimiter, async (req, res) => {
  const name = check.text(req.body?.name, 'Name', { max: 100 });
  const email = check.email(req.body?.email);
  // "photo": a new picture, null to remove it, or left out to keep it.
  const picture = req.body.photo ? readPhoto(req.body.photo) : req.body.photo;
  const user = await User.findById(req.user.id).select('+passwordHash');

  const details = req.body.details && user.role !== 'admin' ? readDetails(req.body.details, user.role) : null;

  // The email is used to log in, so changing it needs the password.
  if (email !== user.email) {
    const current = typeof req.body.currentPassword === 'string' ? req.body.currentPassword : '';
    if (!(await checkPassword(current, user.passwordHash))) {
      throw new check.HttpError(400, 'Enter your current password to change the email.');
    }
    if (await User.exists({ email, _id: { $ne: user._id } })) {
      throw new check.HttpError(409, 'Another account already uses this email.');
    }
  }
  if (details) {
    // Someone added by the Cohort Admin has not given consent yet.
    const consentAt = user.profile?.consentAt ?? (req.body.consent === true ? new Date() : null);
    if (!consentAt) throw new check.HttpError(400, 'Please tick the consent box to save your details.');
    const before = user.profile?.toObject() ?? {};
    user.profile = { ...before, ...details, consentAt };
    // Keeps the institution in the intern list and spreadsheet up to date.
    if (user.role === 'intern') user.college = details.education.institution ?? '';
  }
  user.name = name;
  user.email = email;
  if (picture !== undefined) {
    user.photo = picture ?? undefined;
    user.hasPhoto = Boolean(picture);
  }
  await user.save();
  res.json({ user: user.toPublic() });
});

authRoutes.post('/password', requireLogin, async (req, res) => {
  const next = check.password(req.body?.newPassword, 'New password');
  const user = await User.findById(req.user.id).select('+passwordHash');
  const current = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  if (!(await checkPassword(current, user.passwordHash))) {
    throw new check.HttpError(400, 'Current password is wrong.');
  }
  if (current === next) throw new check.HttpError(400, 'Choose a password different from the current one.');
  user.passwordHash = await hashPassword(next);
  user.mustChangePassword = false;
  user.tokenVersion += 1;
  await user.save();
  // Every other device is logged out; this one carries on with the same record.
  if (user.role === 'intern') {
    await endRecords({ user: user._id, ...(req.sid && { _id: { $ne: req.sid } }) }, 'password');
    if (req.sid) {
      await LoginRecord.updateOne({ _id: req.sid }, { expiresAt: new Date(Date.now() + sessionLength(req.remembered)) });
    }
  }
  startSession(res, user, req.remembered, req.sid); // keeps a "Remember me" login long
  res.json({ user: user.toPublic() });
});
