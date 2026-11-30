// "Middleware" runs before a route. These check who is asking.
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { User } from '../models/User.js';
import { HttpError } from '../utils/http.js';

const COOKIE = 'dhara_session';
const HOURS = 8;

const cookieOptions = () => ({
  httpOnly: true, // JavaScript in the page cannot read it
  sameSite: 'strict', // other websites cannot use it
  secure: config.isProduction, // HTTPS only when hosted
});

export function startSession(res, user) {
  const token = jwt.sign({ sub: user.id, v: user.tokenVersion }, config.jwtSecret, { expiresIn: `${HOURS}h` });
  res.cookie(COOKIE, token, { ...cookieOptions(), maxAge: HOURS * 60 * 60 * 1000 });
}

export function endSession(res) {
  res.clearCookie(COOKIE, cookieOptions());
}

export async function requireLogin(req, res, next) {
  let payload;
  try {
    payload = jwt.verify(req.cookies?.[COOKIE] ?? '', config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw new HttpError(401, 'Please log in.');
  }
  const user = await User.findById(payload.sub);
  if (!user || !user.active || user.pending || user.tokenVersion !== payload.v) {
    throw new HttpError(401, 'Please log in.');
  }
  req.user = user;
  next();
}

// Use after requireLogin, e.g. requireRole('admin').
// It also blocks accounts that still have a temporary password.
export const requireRole = (...roles) => (req, res, next) => {
  if (req.user.mustChangePassword) throw new HttpError(403, 'Please change your temporary password first.');
  if (!roles.includes(req.user.role)) throw new HttpError(403, 'You do not have permission to do that.');
  next();
};
