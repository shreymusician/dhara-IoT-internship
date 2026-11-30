// Sign up, log in, log out, "who am I?" and change password.
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { endSession, requireLogin, startSession } from '../middleware/auth.js';
import { User } from '../models/User.js';
import * as check from '../utils/http.js';
import { checkPassword, hashPassword } from '../utils/passwords.js';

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

authRoutes.post('/login', loginLimiter, async (req, res) => {
  const email = check.email(req.body?.email);
  const plain = check.text(req.body?.password, 'Password', { max: 200 }) && req.body.password;
  const user = await User.findOne({ email }).select('+passwordHash');
  const ok = await checkPassword(plain, user?.passwordHash ?? dummyHash);
  if (!user || !ok || !user.active) throw new check.HttpError(401, 'Wrong email or password.');
  // Only someone who knows the password learns that the account is still waiting.
  if (user.pending) throw new check.HttpError(403, 'Your account is waiting for mentor approval.');
  startSession(res, user);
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
authRoutes.post('/signup', signupLimiter, async (req, res) => {
  const details = {
    name: check.text(req.body?.name, 'Name', { max: 100 }),
    email: check.email(req.body?.email),
    college: check.text(req.body?.college, 'College', { max: 120 }),
    batch: check.text(req.body?.batch, 'Batch', { required: false, max: 120 }),
  };
  const passwordHash = await hashPassword(check.password(req.body?.password));
  if ((await User.countDocuments({ pending: true })) >= MAX_WAITING) {
    throw new check.HttpError(503, 'Sign-ups are paused for now. Please contact your mentor.');
  }
  // The answer is the same whether or not the email is already registered,
  // so strangers cannot use this form to find out who is in the internship.
  if (!(await User.exists({ email: details.email }))) {
    try {
      await User.create({ ...details, role: 'intern', pending: true, passwordHash });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }
  res.status(202).json({ ok: true });
});

authRoutes.post('/logout',(req, res) => {
  endSession(res);
  res.json({ ok: true });
});

authRoutes.get('/me', requireLogin, (req, res) => {
  res.json({ user: req.user.toPublic() });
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
  startSession(res, user);
  res.json({ user: user.toPublic() });
});
