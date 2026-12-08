// Who sent something to the interns. Anything a mentor or the Cohort Admin posts, assigns,
// shares or reviews carries a "sender" (name, role and picture) so nothing arrives
// anonymously. The picture itself is served by routes/photos.js.
import { User } from '../models/User.js';

export const SENDER_FIELDS = 'name role hasPhoto updatedAt';

// A user (or lean user document) in the shape the pages show. Unknown people give null.
export const senderOf = (user) =>
  user?.name
    ? { id: String(user._id ?? user.id), name: user.name, role: user.role, hasPhoto: Boolean(user.hasPhoto), updatedAt: user.updatedAt }
    : null;

// Looks up many senders at once. Returns a function: id -> sender (or null).
export async function sendersFor(ids) {
  const wanted = [...new Set(ids.filter(Boolean).map(String))];
  const people = wanted.length ? await User.find({ _id: { $in: wanted } }).select(SENDER_FIELDS).lean() : [];
  const byId = new Map(people.map((p) => [String(p._id), senderOf(p)]));
  return (id) => (id ? byId.get(String(id)) ?? null : null);
}
