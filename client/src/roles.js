// The three levels: Cohort Admin -> Mentors -> Interns.
export const ROLE_LABELS = { admin: 'Cohort Admin', mentor: 'Mentor', intern: 'Intern' };

// "Staff" run the internship. These helpers only decide what to show;
// the server enforces the real permissions.
export const isStaff = (user) => user.role === 'admin' || user.role === 'mentor';
export const isCohortAdmin = (user) => user.role === 'admin';
