// Checks everything an intern types into the sign-up form.
import { EDUCATION, GENDERS, HEARD_FROM } from '../signupOptions.js';
import { TOPICS } from '../topics.js';
import * as check from './http.js';
import { today } from './progress.js';

const MAX_PHOTO_BYTES = 150 * 1024;

// A value that must come from a dropdown list.
function choice(value, label, options, required) {
  const clean = check.text(value, label, { required });
  if (clean && !options.includes(clean)) throw new check.HttpError(400, `Please choose ${label} from the list.`);
  return clean;
}

function phone(value) {
  const clean = check.text(value, 'Phone number', { max: 10 });
  if (!/^\d{10}$/.test(clean)) {
    throw new check.HttpError(400, 'Please enter a valid 10-digit phone number.');
  }
  return clean;
}

function dateOfBirth(value) {
  const clean = check.date(value, 'Date of birth');
  if (!clean) throw new check.HttpError(400, 'Date of birth is required.');
  const yearsAgo = (n) => `${Number(today().slice(0, 4)) - n}${today().slice(4)}`;
  if (clean > yearsAgo(10) || clean < yearsAgo(100)) {
    throw new check.HttpError(400, 'Please check your date of birth.');
  }
  return clean;
}

function education(value) {
  const status = choice(value?.status, 'Current education status', Object.keys(EDUCATION), true);
  // Only the follow-ups that belong to the chosen status are kept.
  const answers = EDUCATION[status].map((field) => {
    // Always true or false: leaving it undefined would count as required.
    const required = Boolean(field.required);
    return [
      field.name,
      field.options
        ? choice(value[field.name], field.label, field.options, required)
        : check.text(value[field.name], field.label, { required, max: 120 }),
    ];
  });
  return { status, ...Object.fromEntries(answers) };
}

function interests(value = []) {
  if (!Array.isArray(value) || value.some((topic) => !TOPICS.includes(topic))) {
    throw new check.HttpError(400, 'Please choose topics from the list.');
  }
  return [...new Set(value)];
}

// The browser sends a small JPEG as text ("data:image/jpeg;base64,...").
export function photo(value) {
  if (!value) return null;
  const match = typeof value === 'string' && /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  const bytes = match ? Buffer.from(match[1], 'base64') : null;
  // Real JPEG files always start with these three bytes.
  if (!bytes || bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    throw new check.HttpError(400, 'The profile image could not be read. Please choose another photo.');
  }
  if (bytes.length > MAX_PHOTO_BYTES) throw new check.HttpError(400, 'The profile image is too large.');
  return bytes;
}

// Changes made later on the "My account" page by an intern or a mentor.
export function readDetails(body, role) {
  const shared = {
    phone: phone(body?.phone),
    gender: choice(body.gender, 'Gender', GENDERS, true),
    dateOfBirth: dateOfBirth(body.dateOfBirth),
    pincode: check.pincode(body.pincode),
    city: check.text(body.city, 'City', { max: 80 }),
    state: check.text(body.state, 'State', { max: 80 }),
    interests: interests(body.interests),
  };
  if (role === 'intern') return { ...shared, education: education(body.education) };
  return {
    ...shared,
    organisation: check.text(body.organisation, 'Organisation', { required: false, max: 120 }),
    jobRole: check.text(body.jobRole, 'Job role', { required: false, max: 120 }),
  };
}

// The shorter form a mentor fills in from an invitation link.
export function readMentorSignup(body = {}) {
  if (body.consent !== true) throw new check.HttpError(400, 'Please tick the consent box to continue.');
  const name = check.text(body.name, 'Full name', { max: 100 });
  const email = check.email(body.email);
  const picture = photo(body.photo);
  return {
    name,
    email,
    hasPhoto: Boolean(picture),
    photo: picture ?? undefined,
    profile: {
      phone: phone(body.phone),
      gender: choice(body.gender, 'Gender', GENDERS, true),
      dateOfBirth: dateOfBirth(body.dateOfBirth),
      pincode: check.pincode(body.pincode),
      city: check.text(body.city, 'City', { max: 80 }),
      state: check.text(body.state, 'State', { max: 80 }),
      organisation: check.text(body.organisation, 'Organisation', { required: false, max: 120 }),
      jobRole: check.text(body.jobRole, 'Job role', { required: false, max: 120 }),
      interests: interests(body.interests), // shown as "areas of expertise"
      consentAt: new Date(),
    },
  };
}

export function readSignup(body = {}) {
  if (body.consent !== true) throw new check.HttpError(400, 'Please tick the consent box to continue.');
  const name = check.text(body.name, 'Full name', { max: 100 });
  const email = check.email(body.email);
  const heardFrom = choice(body.heardFrom, 'How you heard about us', HEARD_FROM, false);
  const study = education(body.education);
  const picture = photo(body.photo);
  return {
    name,
    email,
    // Also shown in the intern list, search and spreadsheet.
    college: study.institution ?? '',
    hasPhoto: Boolean(picture),
    photo: picture ?? undefined,
    profile: {
      phone: phone(body.phone),
      gender: choice(body.gender, 'Gender', GENDERS, true),
      dateOfBirth: dateOfBirth(body.dateOfBirth),
      pincode: check.pincode(body.pincode),
      city: check.text(body.city, 'City', { max: 80 }),
      state: check.text(body.state, 'State', { max: 80 }),
      education: study,
      interests: interests(body.interests),
      heardFrom,
      heardOther: heardFrom === 'Other' ? check.text(body.heardOther, 'Other source', { required: false, max: 120 }) : '',
      consentAt: new Date(),
    },
  };
}
