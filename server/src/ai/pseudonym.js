// Names never go to an AI company. Each person is sent as a code such as
// "Intern-4F2A", and the real names are put back on our side.
import { User } from '../models/User.js';

const LABEL = { intern: 'Intern', mentor: 'Mentor', admin: 'Admin' };
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function pseudonyms() {
  const users = await User.find({}).select('name role').sort({ _id: 1 }).lean();
  const codes = new Map(); // user id -> code
  const taken = new Set();
  for (const user of users) {
    const hex = String(user._id).toUpperCase();
    let length = 4;
    let code = `${LABEL[user.role]}-${hex.slice(-length)}`;
    while (taken.has(code)) code = `${LABEL[user.role]}-${hex.slice(-(length += 1))}`;
    taken.add(code);
    codes.set(String(user._id), code);
  }

  const byName = new Map(); // lower-case name -> code
  const add = (name, id) => {
    const key = name.trim().toLowerCase();
    if (key && !byName.has(key)) byName.set(key, codes.get(String(id)));
  };
  for (const user of users) add(user.name, user._id);
  for (const user of users) {
    const first = user.name.trim().split(/\s+/)[0];
    if (first.length >= 3) add(first, user._id);
  }
  // One pattern for every name, so a code that has been put in is never changed
  // again. Longer names come first, so "Asha Demo" is not half replaced.
  const choices = [...byName.keys()].sort((a, b) => b.length - a.length).map(escape).join('|');
  const anyName = choices && new RegExp(`(?<![\\p{L}\\p{N}])(?:${choices})(?![\\p{L}\\p{N}])`, 'giu');

  return {
    codeOf: (id) => codes.get(String(id)) ?? 'Someone',
    // Removes names, email addresses and phone numbers from any text.
    scrub(text = '') {
      const clean = String(text)
        .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[email]')
        // Ten or more digits, so that dates are left alone.
        .replace(/\+?\d[\d\s-]{8,}\d/g, (found) => (found.replace(/\D/g, '').length >= 10 ? '[number]' : found));
      return anyName ? clean.replace(anyName, (found) => byName.get(found.toLowerCase()) ?? found) : clean;
    },
    // code -> real name, for showing replies to people allowed to see them.
    namesFor: (ids) =>
      Object.fromEntries(
        users.filter((u) => !ids || ids.includes(String(u._id))).map((u) => [codes.get(String(u._id)), u.name]),
      ),
  };
}

// Puts real names back into a reply. The AI sometimes writes the dash in a code
// as a non-breaking hyphen or an en dash, writes it in lower case, or shortens a
// list ("Intern-5C09, 1907, 7834"), so all of those are understood.
const DASH = '[-\\u2010-\\u2015\\u2212]';
const CODE = new RegExp(`\\b(Intern|Mentor|Admin)${DASH}([0-9A-F]{4,24})\\b`, 'gi');
const SHORT_LIST = new RegExp(
  `\\b(Intern|Mentor|Admin)${DASH}[0-9A-F]{4,24}(?:\\s*(?:,|and|&)\\s*(?:and\\s+)?(?=[0-9A-F]*\\d)[0-9A-F]{4,24}\\b)+`,
  'gi',
);

export function restoreNames(text, names) {
  const label = (role) => role[0].toUpperCase() + role.slice(1).toLowerCase();
  const named = (role, hex) => names[`${label(role)}-${hex.toUpperCase()}`];
  const expand = (run, role) =>
    run.replace(new RegExp(`\\b${role}${DASH}([0-9A-F]{4,24})\\b|\\b(?=[0-9A-F]*\\d)([0-9A-F]{4,24})\\b`, 'gi'), (found, first, bare) => {
      const hex = (first ?? bare).toUpperCase();
      const exact = named(role, hex);
      if (exact) return exact;
      // A shortened code: match on the end of a longer code.
      const tail = Object.keys(names).find((code) => code.startsWith(`${label(role)}-`) && code.endsWith(hex));
      return tail ? names[tail] : found;
    });
  return String(text)
    .replace(SHORT_LIST, (run, role) => expand(run, role))
    .replace(CODE, (found, role, hex) => named(role, hex) ?? found);
}
