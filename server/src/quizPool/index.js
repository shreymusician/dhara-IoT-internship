// The question pool for the Dhara Quiz. Every question has one right answer out of four.
//
// To add questions, put new lines at the END of a file in this folder, never in the
// middle: a question's id (T001, E001, A001) comes from its position, and old attempts
// remember the ids they used.
import aptitude from './aptitude.js';
import environment from './environment.js';
import technical from './technical.js';

export const TECHNICAL = 'Technical';
export const ENVIRONMENT = 'DHARA & Environment';
export const APTITUDE = 'Aptitude';

function build(category, prefix, rows) {
  return rows.map(([prompt, right, ...wrong], i) => ({
    id: `${prefix}${String(i + 1).padStart(3, '0')}`,
    category,
    prompt,
    // The right answer is written first; it is mixed up when a quiz is made.
    options: [right, ...wrong],
  }));
}

export const POOL = {
  [TECHNICAL]: build(TECHNICAL, 'T', technical),
  [ENVIRONMENT]: build(ENVIRONMENT, 'E', environment),
  [APTITUDE]: build(APTITUDE, 'A', aptitude),
};
