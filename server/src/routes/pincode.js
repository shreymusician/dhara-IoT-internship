// Finds the city (district) and state for an Indian pincode.
// The data comes from the free India Post service at api.postalpincode.in.
// Our server asks it, so only the pincode is shared, never anything about the person.
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
import * as check from '../utils/http.js';

export const pincodeRoutes = Router();

// Generous, because a whole class may share one internet connection.
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many pincode lookups. Please type your city and state.' },
});

// Remember answers, so the same pincode is only looked up once.
const cache = new Map();
const MAX_CACHED = 2000;

async function lookUp(code) {
  let data;
  try {
    const res = await fetch(config.pincodeApi + code, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`Pincode service answered ${res.status}`);
    data = await res.json();
  } catch {
    throw new check.HttpError(503, 'Pincode lookup is not available. Please type your city and state.');
  }
  const office = data?.[0]?.PostOffice?.[0];
  if (!office?.District || !office?.State) return null;
  return { city: String(office.District), state: String(office.State) };
}

pincodeRoutes.get('/:code', limiter, async (req, res) => {
  const code = check.pincode(req.params.code);
  let place = cache.get(code);
  if (!place) {
    place = await lookUp(code);
    if (!place) throw new check.HttpError(404, 'We could not find this pincode. Check it, or type city and state.');
    if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value);
    cache.set(code, place);
  }
  res.json(place);
});
