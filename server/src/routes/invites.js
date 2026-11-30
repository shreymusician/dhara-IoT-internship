// Mentor invitations.
//  1. The Cohort Admin creates a link that works for 10 minutes.
//  2. The first device that opens it gets a private cookie; no other device can use it.
//  3. The person fills in the form once, and becomes a mentor.
import crypto from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
import { requireLogin, requireRole, startSession } from '../middleware/auth.js';
import { Invite } from '../models/Invite.js';
import { User } from '../models/User.js';
import * as check from '../utils/http.js';
import { hashPassword } from '../utils/passwords.js';
import { readMentorSignup } from '../utils/signup.js';

export const inviteRoutes = Router();

export const INVITE_MINUTES = 10;
const MAX_ACTIVE = 20;

const secret = () => crypto.randomBytes(32).toString('base64url');
const hash = (value) => crypto.createHash('sha256').update(value).digest('hex');
const secondsLeft = (invite) => Math.max(0, Math.floor((invite.expiresAt - Date.now()) / 1000));
const deviceCookie = (invite) => `dhara_invite_${invite.id}`;
const stillOpen = () => ({ usedAt: null, expiresAt: { $gt: new Date() } });

/* ---------- Cohort Admin ---------- */
const cohortAdmin = [requireLogin, requireRole('admin')];

inviteRoutes.post('/', cohortAdmin, async (req, res) => {
  if ((await Invite.countDocuments(stillOpen())) >= MAX_ACTIVE) {
    throw new check.HttpError(429, 'Too many open invitations. Cancel some or wait a few minutes.');
  }
  const token = secret();
  const invite = await Invite.create({
    tokenHash: hash(token),
    createdBy: req.user._id,
    expiresAt: new Date(Date.now() + INVITE_MINUTES * 60 * 1000),
  });
  // The secret is shown only now; it cannot be looked up again.
  res.status(201).json({ id: invite.id, token, secondsLeft: secondsLeft(invite) });
});

inviteRoutes.get('/', cohortAdmin, async (req, res) => {
  const invites = await Invite.find(stillOpen()).sort({ createdAt: -1 });
  res.json({
    invites: invites.map((i) => ({
      id: i.id,
      createdAt: i.createdAt,
      secondsLeft: secondsLeft(i),
      opened: Boolean(i.deviceHash),
    })),
  });
});

inviteRoutes.delete('/:id', cohortAdmin, async (req, res) => {
  const removed = await Invite.findByIdAndDelete(check.objectId(req.params.id, 'Invitation'));
  if (!removed) throw new check.HttpError(404, 'Invitation not found.');
  res.json({ ok: true });
});

/* ---------- The invited person (not logged in) ---------- */
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait 15 minutes.' },
});

const otherDevice = () =>
  new check.HttpError(403, 'This link was already opened on another device or browser. Ask for a new link.');

// Finds a usable invitation for the secret in the link.
async function findInvite(token) {
  const value = check.text(token, 'Invitation', { max: 100 });
  const invite = await Invite.findOne({ tokenHash: hash(value) });
  if (!invite) throw new check.HttpError(404, 'This invitation link is not valid.');
  if (invite.usedAt) throw new check.HttpError(410, 'This invitation has already been used.');
  if (!secondsLeft(invite)) throw new check.HttpError(410, 'This invitation has expired. Ask for a new link.');
  return invite;
}

function isSameDevice(req, invite) {
  const value = req.cookies?.[deviceCookie(invite)];
  return Boolean(value) && hash(value) === invite.deviceHash;
}

inviteRoutes.post('/open', limiter, async (req, res) => {
  const invite = await findInvite(req.body?.token);
  if (!invite.deviceHash) {
    const device = secret();
    // "deviceHash: null" in the search means only one device can win, even if two open at once.
    const claimed = await Invite.updateOne({ _id: invite._id, deviceHash: null }, { deviceHash: hash(device) });
    if (!claimed.modifiedCount) throw otherDevice();
    res.cookie(deviceCookie(invite), device, {
      httpOnly: true,
      sameSite: 'strict',
      secure: config.isProduction,
      maxAge: INVITE_MINUTES * 60 * 1000,
      path: '/api/invites',
    });
  } else if (!isSameDevice(req, invite)) {
    throw otherDevice();
  }
  res.json({ secondsLeft: secondsLeft(invite) });
});

inviteRoutes.post('/accept', limiter, async (req, res) => {
  const invite = await findInvite(req.body?.token);
  if (!isSameDevice(req, invite)) throw otherDevice();

  const details = readMentorSignup(req.body);
  const passwordHash = await hashPassword(check.password(req.body?.password));
  if (await User.exists({ email: details.email, rejected: { $ne: true } })) {
    throw new check.HttpError(409, 'An account with this email already exists. Use a different email.');
  }

  // Mark the link as used first, so it can never create two accounts.
  const taken = await Invite.updateOne({ _id: invite._id, ...stillOpen() }, { usedAt: new Date() });
  if (!taken.modifiedCount) throw new check.HttpError(410, 'This invitation can no longer be used.');
  let user;
  try {
    await User.deleteOne({ email: details.email, role: 'intern', rejected: true });
    user = await User.create({ ...details, role: 'mentor', passwordHash });
  } catch (error) {
    // Something went wrong: give the invitation back.
    await Invite.updateOne({ _id: invite._id }, { usedAt: null });
    throw error;
  }
  res.clearCookie(deviceCookie(invite), { path: '/api/invites' });
  startSession(res, user);
  res.status(201).json({ user: user.toPublic() });
});
