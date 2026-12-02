import { HttpError } from './http.js';

// Who counts as an intern, and who may delete shared items. The hierarchy is:
//   Cohort Admin (role "admin") -> Mentors -> Interns
// Everyone is in one internship, so every mentor works with every intern.

// Personal details belong to the person: nobody else may change them, whatever
// their rank. Each person edits their own under "My account" (routes/auth.js).
const PERSONAL = ['name', 'email', 'college', 'photo', 'profile', 'details', 'phone'];

export function refusePersonalChanges(body) {
  if (PERSONAL.some((field) => body?.[field] !== undefined)) {
    throw new HttpError(403, 'Only the person themselves can change their personal details, under My account.');
  }
}

// Database filter for approved interns.
export const approvedInterns = { role: 'intern', pending: { $ne: true } };

// Announcements and resources: staff may delete their own, the Cohort Admin any.
export const canRemove = (user, item) => user.role === 'admin' || String(item.createdBy) === user.id;
