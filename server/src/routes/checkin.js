// The public check-in page for a meeting. Nobody needs to be logged in: an intern opens the
// link from the meeting chat, proves who they are with their email and password, rates the
// meeting, and is marked present. Nothing here starts a login session.
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { Session } from '../models/Session.js';
import { User } from '../models/User.js';
import { fingerprint, isOpen, settleIfDue } from '../utils/checkin.js';
import * as check from '../utils/http.js';
import { checkPassword, hashPassword } from '../utils/passwords.js';
import { approvedInterns } from '../utils/scope.js';
import { humanCheck } from '../utils/turnstile.js';

export const checkinRoutes = Router();

// Same guard as the login form: 10 failed tries per 15 minutes.
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many failed attempts. Please wait 15 minutes.' },
});
const lookups = rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false });

const dummyHash = await hashPassword('not-a-real-password');

async function findOpen(token) {
  if (typeof token !== 'string' || token.length > 100) throw new check.HttpError(404, 'This check-in link is not valid.');
  const found = await Session.findOne({ 'checkIn.hash': fingerprint(token) });
  if (!found) throw new check.HttpError(404, 'This check-in link is not valid. Ask your mentor for a new one.');
  if (!isOpen(found)) {
    await settleIfDue(found);
    throw new check.HttpError(410, 'This check-in link has expired. Ask your mentor if you still need to be marked.');
  }
  return found;
}

// Lets the page show which meeting this is before anyone types anything.
checkinRoutes.get('/:token', lookups, async (req, res) => {
  const session = await findOpen(req.params.token);
  res.json({ title: session.title, date: session.date, expiresAt: session.checkIn.expiresAt });
});

checkinRoutes.post('/:token', humanCheck, limiter, async (req, res) => {
  const email = check.email(req.body?.email);
  const plain = check.text(req.body?.password, 'Password', { max: 200 }) && req.body.password;
  const rating = req.body?.rating;
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new check.HttpError(400, 'Please rate the meeting from 1 to 5 stars.');
  const feedback = check.text(req.body?.feedback, 'Feedback', { required: false, max: 1000 });

  const session = await findOpen(req.params.token);
  const user = await User.findOne({ email }).select('+passwordHash');
  const ok = await checkPassword(plain, user?.passwordHash ?? dummyHash);
  const eligible = user && ok && user.role === 'intern' && !user.pending && user.active !== false;
  if (!eligible) throw new check.HttpError(401, 'Wrong email or password.');

  // One check-in per person; the first claim wins even if two requests arrive together.
  const mark = { intern: user._id, status: 'present', checkedInAt: new Date(), rating, feedback };
  const updated = await Session.findOneAndUpdate(
    { _id: session._id, 'records.intern': { $ne: user._id } },
    { $push: { records: mark } },
    { returnDocument: 'after' },
  );
  if (!updated) {
    // Marked by staff earlier, or already checked in: add the rating if there is none yet.
    const rated = await Session.findOneAndUpdate(
      { _id: session._id, records: { $elemMatch: { intern: user._id, checkedInAt: { $exists: false } } } },
      { $set: { 'records.$.status': 'present', 'records.$.checkedInAt': mark.checkedInAt, 'records.$.rating': rating, 'records.$.feedback': feedback } },
    );
    if (!rated) throw new check.HttpError(409, 'You have already checked in to this meeting.');
  }
  res.status(201).json({ ok: true, title: session.title, name: user.name });
});
