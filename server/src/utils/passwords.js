import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

// A "hash" is a one-way scramble. We store only the hash, never the password.
export const hashPassword = (plain) => bcrypt.hash(plain, 12);
export const checkPassword = (plain, hash) => bcrypt.compare(plain, hash);

// Random temporary password without look-alike characters (0/O, 1/l/I).
export function temporaryPassword(length = 12) {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return Array.from({ length }, () => chars[crypto.randomInt(chars.length)]).join('');
}
