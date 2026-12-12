// "Middleware" runs before a route. These check who is asking.
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { User } from '../models/User.js';
import { HttpError } from '../utils/http.js';
import { touch } from '../utils/activity.js';
import { seen } from '../utils/presence.js';
import { ticketSession } from '../utils/tickets.js';

const COOKIE = 'dhara_session';
const HOURS = 8;
const REMEMBER_DAYS = 30;
const SESSION_MAX_AGE = HOURS * 60 * 60 * 1000;
const REMEMBER_MAX_AGE = REMEMBER_DAYS * 24 * 60 * 60 * 1000;

const cookieOptions = () => ({
  httpOnly: true, // JavaScript in the page cannot read it
  sameSite: 'strict', // other websites cannot use it
  secure: config.isProduction, // HTTPS only when hosted
});

// How long a login lasts, in milliseconds.
export const sessionLength = (rememberMe) => (rememberMe ? REMEMBER_MAX_AGE : SESSION_MAX_AGE);

// "sid" is the id of an intern's login record.
export function startSession(res, user, rememberMe = false, sid) {
  const maxAge = sessionLength(rememberMe);
  const expiresIn = rememberMe ? `${REMEMBER_DAYS}d` : `${HOURS}h`;
  const token = jwt.sign({ sub: user.id, v: user.tokenVersion, sid }, config.jwtSecret, { expiresIn });
  res.cookie(COOKIE, token, { ...cookieOptions(), maxAge });
}

export function endSession(res) {
  res.clearCookie(COOKIE, cookieOptions());
}

// Who does the login cookie belong to? null if it is missing, expired or cancelled.
export async function sessionOf(req) {
  let payload;
  try {
    payload = jwt.verify(req.cookies?.[COOKIE] ?? '', config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    return null;
  }
  const user = await User.findById(payload.sub);
  if (!user || user.tokenVersion !== payload.v) return null;
  return { user, payload };
}

export async function requireLogin(req, res, next) {
  // The cookie first; a file link opened outside the app carries a ticket instead.
  const session = (await sessionOf(req)) ?? (await ticketSession(req));
  if (!session) throw new HttpError(401, 'Please log in.');
  const { user, payload } = session;
  req.user = user;
  req.remembered = payload.exp - payload.iat > HOURS * 60 * 60;
  req.sid = payload.sid;
  touch(payload.sid);
  seen(user.id);
  next();
}

// Use after requireLogin, e.g. requireRole('admin').
// Applicants may log in to check their status, but this keeps them (and anyone
// deactivated or with a temporary password) away from the internship itself.
export const requireRole = (...roles) => (req, res, next) => {
  if (req.user.status() !== 'approved') throw new HttpError(403, 'Your account does not have access yet.');
  if (req.user.mustChangePassword) throw new HttpError(403, 'Please change your temporary password first.');
  if (!roles.includes(req.user.role)) throw new HttpError(403, 'You do not have permission to do that.');
  next();
};
