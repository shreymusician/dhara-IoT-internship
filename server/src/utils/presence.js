// Remembers when each person last had the app open ("Active 5 min ago").
import { User } from '../models/User.js';

const SAVE_EVERY_MS = 60000;
const saved = new Map();

// Never makes a request wait. "now" forces a save, used when someone goes offline.
export function seen(userId, now = false) {
  const id = String(userId);
  const time = Date.now();
  if (!now && time - (saved.get(id) ?? 0) < SAVE_EVERY_MS) return;
  saved.set(id, time);
  // "timestamps: false" leaves the account's "updated" time (used for photos) alone.
  User.updateOne({ _id: id }, { lastSeenAt: new Date(time) }, { timestamps: false }).catch((error) =>
    console.error('Could not save the last active time:', error.message),
  );
}
