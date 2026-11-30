// Who counts as an intern, and who may delete shared items. The hierarchy is:
//   Cohort Admin (role "admin") -> Mentors -> Interns
// Everyone is in one internship, so every mentor works with every intern.

// Database filter for approved interns.
export const approvedInterns = { role: 'intern', pending: { $ne: true } };

// Announcements and resources: staff may delete their own, the Cohort Admin any.
export const canRemove = (user, item) => user.role === 'admin' || String(item.createdBy) === user.id;
