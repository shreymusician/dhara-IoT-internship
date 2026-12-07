// Cloudflare Turnstile: a "are you a person?" check that runs in the visitor's browser.
// The browser gets a one-time token; here we ask Cloudflare whether it is genuine.
// Without keys in .env the check is simply off, so the app still works while developing.
import { config } from '../config.js';
import * as check from './http.js';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export const humanCheckOn = () => Boolean(config.turnstile.siteKey && config.turnstile.secretKey);

// Express middleware for the public forms. The browser sends the token as "humanToken".
export async function humanCheck(req, res, next) {
  if (!humanCheckOn()) return next();
  const token = req.body?.humanToken;
  if (typeof token !== 'string' || !token || token.length > 2048) {
    throw new check.HttpError(400, 'Please complete the security check first.');
  }
  let result;
  try {
    const answer = await fetch(VERIFY_URL, {
      method: 'POST',
      body: new URLSearchParams({ secret: config.turnstile.secretKey, response: token, remoteip: req.ip ?? '' }),
      signal: AbortSignal.timeout(5000),
    });
    result = await answer.json();
  } catch {
    // If we cannot reach Cloudflare we do not let anyone through unchecked.
    throw new check.HttpError(503, 'The security check is unavailable right now. Please try again in a minute.');
  }
  if (!result?.success) throw new check.HttpError(400, 'The security check failed. Please try again.');
  next();
}
