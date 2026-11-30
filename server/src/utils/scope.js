// Who may see which interns. The hierarchy is:
//   Cohort Admin (role "admin") -> everyone
//   Mentor       (role "mentor") -> only the interns assigned to them
import { User } from '../models/User.js';

// Database filter for the approved interns this staff member is responsible for.
export function internFilter(user) {
  const filter = { role: 'intern', pending: { $ne: true } };
  if (user.role === 'mentor') filter.mentor = user._id;
  return filter;
}

// For a mentor: the ids of their interns. For the Cohort Admin: null, meaning "all".
export async function visibleInternIds(user) {
  if (user.role !== 'mentor') return null;
  const ids = await User.find(internFilter(user)).distinct('_id');
  return new Set(ids.map(String));
}

export const canSee = (ids, id) => ids === null || ids.has(String(id));

// Announcements and resources: staff may delete their own, the Cohort Admin any.
export const canRemove = (user, item) => user.role === 'admin' || String(item.createdBy) === user.id;
