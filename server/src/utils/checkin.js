// The check-in link: a random secret that is valid for a few minutes. Interns who open it
// and confirm who they are (email and password) are marked present; once it runs out,
// everyone who never checked in is marked absent.
import crypto from 'node:crypto';
import { Session } from '../models/Session.js';
import { User } from '../models/User.js';
import { approvedInterns } from './scope.js';

export const LINK_MINUTES = 5;

export const fingerprint = (token) => crypto.createHash('sha256').update(token).digest('hex');

export function newLink() {
  const token = crypto.randomBytes(24).toString('base64url');
  return { token, hash: fingerprint(token), expiresAt: new Date(Date.now() + LINK_MINUTES * 60_000) };
}

export const isOpen = (session) => Boolean(session.checkIn?.expiresAt && session.checkIn.expiresAt.getTime() > Date.now());

// After the link has run out, interns without a mark are marked absent (once).
// Called whenever attendance is read, so no timer or background job is needed.
export async function settleIfDue(session) {
  const check = session.checkIn;
  if (!check?.expiresAt || check.settled || isOpen(session)) return session;
  // Claim the job first, so two requests at the same moment cannot both do it.
  const claimed = await Session.findOneAndUpdate(
    { _id: session._id, 'checkIn.settled': { $ne: true } },
    { $set: { 'checkIn.settled': true } },
    { returnDocument: 'after' },
  );
  if (!claimed) return Session.findById(session._id);
  const marked = new Set(claimed.records.map((r) => String(r.intern)));
  const everyone = await User.find({ ...approvedInterns, active: { $ne: false } }).select('_id').lean();
  const missing = everyone.filter((u) => !marked.has(String(u._id)));
  if (missing.length) {
    await Session.updateOne(
      { _id: claimed._id },
      { $push: { records: { $each: missing.map((u) => ({ intern: u._id, status: 'absent' })) } } },
    );
  }
  return Session.findById(session._id);
}
