// Small helpers for errors and for checking what the browser sends us.
import mongoose from 'mongoose';

// The message of an HttpError is written for people, so it is shown, except for a plain
// 500, which stands for "something broke" and could reveal internals. Pass expose = true to
// show a 500's message when it is safe and tells the person (or the Cohort Admin) what to do.
export class HttpError extends Error {
  constructor(status, message, expose = status !== 500) {
    super(message);
    this.status = status;
    this.expose = expose;
  }
}

// Returns trimmed text, or throws a friendly error.
// Insisting on real strings also blocks "database injection" tricks such as {"$ne": null}.
export function text(value, label, { required = true, max = 200 } = {}) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') throw new HttpError(400, `${label} must be text.`);
  const clean = value.trim();
  if (required && !clean) throw new HttpError(400, `${label} is required.`);
  if (clean.length > max) throw new HttpError(400, `${label} must be at most ${max} characters.`);
  return clean;
}

export function email(value) {
  const clean = text(value, 'Email').toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) throw new HttpError(400, 'Please enter a valid email.');
  return clean;
}

// Passwords that attackers try first. Matching is on lower case.
const COMMON = new Set([
  '1234567890', '0123456789', '12345678910', '1q2w3e4r5t', 'qwertyuiop', 'asdfghjkl', 'abcdefghij', 'iloveyou123',
]);
const COMMON_WORD = /^(password|passw0rd|qwerty|letmein|welcome|admin|iloveyou|dhara|internship|changeme)[\d\W_]*$/;

export function password(value, label = 'Password') {
  if (typeof value !== 'string' || value.length < 10) {
    throw new HttpError(400, `${label} must be at least 10 characters.`);
  }
  const lower = value.toLowerCase();
  if (COMMON.has(lower) || COMMON_WORD.test(lower) || new Set(lower).size <= 3) {
    throw new HttpError(400, `${label} is too easy to guess. Use a few unrelated words, with numbers or symbols.`);
  }
  // bcrypt only reads the first 72 bytes of a password.
  if (Buffer.byteLength(value) > 72) throw new HttpError(400, `${label} is too long.`);
  return value;
}

export function objectId(value, label = 'Item') {
  if (typeof value !== 'string' || !mongoose.isValidObjectId(value) || value.length !== 24) {
    throw new HttpError(404, `${label} not found.`);
  }
  return value;
}

// Indian pincodes have six digits and never start with 0.
export function pincode(value) {
  const clean = text(value, 'Pincode', { max: 6 });
  if (!/^[1-9]\d{5}$/.test(clean)) throw new HttpError(400, 'Please enter a valid 6-digit pincode.');
  return clean;
}

// Only normal web links are allowed (never "javascript:" links).
export function webLink(value) {
  const clean = text(value, 'Link', { required: false, max: 500 });
  if (!clean) return '';
  let url;
  try {
    url = new URL(clean);
  } catch {
    throw new HttpError(400, 'Link must be a full web address, starting with https://');
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new HttpError(400, 'Link must start with http:// or https://');
  }
  return url.href;
}

export function date(value, label = 'Date') {
  const clean = text(value, label, { required: false, max: 10 });
  if (!clean) return '';
  const parsed = new Date(`${clean}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean) || Number.isNaN(parsed.getTime()) || !parsed.toISOString().startsWith(clean)) {
    throw new HttpError(400, `${label} is not a valid date.`);
  }
  return clean;
}
