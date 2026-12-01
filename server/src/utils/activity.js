// Keeps track of when interns log in and out.
import { LoginRecord } from '../models/LoginRecord.js';

const TOUCH_EVERY_MS = 60000; // "last active" is saved at most once a minute
const touched = new Map();

export const openRecord = (user, expiresAt) => LoginRecord.create({ user: user._id, expiresAt });

// Remembers that this login is still being used. Never makes a request wait.
export function touch(sid, now = Date.now()) {
  if (!sid || now - (touched.get(sid) ?? 0) < TOUCH_EVERY_MS) return;
  touched.set(sid, now);
  LoginRecord.updateOne({ _id: sid, logoutAt: null }, { lastSeenAt: new Date(now) }).catch((error) =>
    console.error('Could not save the last active time:', error.message),
  );
}

// Marks logins as ended. Those that had already expired are left as they are,
// because nobody knows when they stopped being used.
export async function endRecords(filter, endedBy) {
  const now = new Date();
  await LoginRecord.updateMany(
    { ...filter, logoutAt: null, expiresAt: { $gt: now } },
    { logoutAt: now, lastSeenAt: now, endedBy },
  );
}
