// The choices on the sign-up form. The browser builds the form from this file and
// the server checks the answers against it, so you only edit questions here.
import { TOPICS } from './topics.js';

export const GENDERS = ['Female', 'Male', 'Other', 'Prefer not to say'];

export const HEARD_FROM = [
  'College or school',
  'Friend or classmate',
  'Teacher or mentor',
  'WhatsApp',
  'Instagram',
  'LinkedIn',
  'DHARA website',
  'Event or workshop',
  'Other',
];

const numbers = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i));

// Follow-up questions for each education status.
// "institution" is always the name of the school, college or company.
export const EDUCATION = {
  School: [
    { name: 'institution', label: 'School name', required: true },
    { name: 'grade', label: 'Class / Grade', options: [...numbers(6, 10), 'Other'] },
    { name: 'board', label: 'Board', options: ['CBSE', 'ICSE', 'State', 'Other'] },
  ],
  'Pre-University': [
    { name: 'institution', label: 'College name', required: true },
    { name: 'year', label: 'Year', options: ['1st PU', '2nd PU'] },
    { name: 'stream', label: 'Stream', options: ['Science', 'Commerce', 'Arts', 'Other'] },
  ],
  College: [
    { name: 'institution', label: 'Institution name', required: true },
    { name: 'branch', label: 'Branch', required: true },
    { name: 'semester', label: 'Semester', options: numbers(1, 10), required: true },
  ],
  Employed: [
    { name: 'institution', label: 'Company or organisation name', required: true },
    { name: 'role', label: 'Job role' },
    { name: 'experience', label: 'Years of experience', options: ['Less than 1', '1 to 2', '3 to 5', 'More than 5'] },
  ],
  'Not applicable': [],
};

export const signupOptions = { genders: GENDERS, heardFrom: HEARD_FROM, education: EDUCATION, topics: TOPICS };
