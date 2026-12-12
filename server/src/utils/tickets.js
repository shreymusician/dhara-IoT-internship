// Phones often open a file outside the app (another browser, a PDF viewer, the download
// manager), where the login cookie does not exist. A "ticket" is a short-lived pass that
// travels in the file's link instead.
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { User } from '../models/User.js';

const MINUTES = 10; // the app fetches a fresh one every few minutes

// Not the cookie's key, so a ticket can never be used as a login.
const key = () => `${config.jwtSecret}:file-ticket`;

export const fileTicket = (user) =>
  jwt.sign({ sub: user.id, v: user.tokenVersion }, key(), { expiresIn: `${MINUTES}m` });

// Which requests may a ticket open? "path" has no query string,
// for example /api/resources/65f0c2/file
// Only reading a stored file: nothing that changes data, and no other page of the API.
const FILE_PATHS = /^\/api\/(resources\/[a-f0-9]+\/file|certificates\/[a-f0-9]+\/file|assignments\/[a-f0-9]+\/(submission\/)?files\/[a-f0-9]+)$/i;

export function ticketAllows(method, path) {
  // Some download managers ask with HEAD (the headers only) before GET.
  return (method === 'GET' || method === 'HEAD') && FILE_PATHS.test(path);
}

// Who does the ticket in this request belong to? null if there is none, or it is not allowed.
export async function ticketSession(req) {
  const { ticket } = req.query;
  if (typeof ticket !== 'string' || !ticketAllows(req.method, req.originalUrl.split('?')[0])) return null;
  let payload;
  try {
    payload = jwt.verify(ticket, key(), { algorithms: ['HS256'] });
  } catch {
    return null;
  }
  const user = await User.findById(payload.sub);
  if (!user || user.tokenVersion !== payload.v) return null;
  return { user, payload };
}
