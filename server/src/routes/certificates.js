// Completion certificates. Staff issue and withdraw them; an intern sees only their own.
// Checking a certificate by its code is public, so an employer or college can confirm it.
import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { Certificate } from '../models/Certificate.js';
import { User } from '../models/User.js';
import * as check from '../utils/http.js';
import { notify } from '../utils/notify.js';
import { today } from '../utils/progress.js';
import { approvedInterns } from '../utils/scope.js';

export const certificateRoutes = Router();

// Letters and digits without the look-alikes (0/O, 1/I), so a code is easy to read out loud.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => {
  const bytes = randomBytes(12);
  const chars = [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join('');
  return `DHARA-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
};

const present = (c) => ({
  id: String(c._id),
  internId: String(c.intern),
  internName: c.internName,
  title: c.title,
  citation: c.citation,
  issuedOn: c.issuedOn,
  issuedByName: c.issuedByName,
  code: c.code,
});

// Public: confirms a code and shows only what is printed on the certificate itself.
const lookups = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false });
certificateRoutes.get('/verify/:code', lookups, async (req, res) => {
  const code = String(req.params.code).toUpperCase().slice(0, 40);
  const found = await Certificate.findOne({ code }).lean();
  if (!found) throw new check.HttpError(404, 'No certificate matches this code.');
  res.json({ certificate: present(found) });
});

certificateRoutes.use(requireLogin, requireRole('admin', 'mentor', 'intern'));

certificateRoutes.get('/', async (req, res) => {
  const filter = req.user.role === 'intern' ? { intern: req.user._id } : {};
  const certificates = await Certificate.find(filter).sort({ issuedOn: -1, createdAt: -1 }).limit(500).lean();
  res.json({ certificates: certificates.map(present) });
});

const staff = requireRole('admin', 'mentor');

certificateRoutes.post('/', staff, async (req, res) => {
  const intern = await User.findOne({ ...approvedInterns, _id: check.objectId(req.body?.intern, 'Intern') });
  if (!intern) throw new check.HttpError(404, 'Intern not found.');
  const issuedOn = check.date(req.body?.issuedOn, 'Date') || today();
  const certificate = await Certificate.create({
    intern: intern._id,
    internName: intern.name,
    title: check.text(req.body?.title ?? 'Certificate of Completion', 'Title', { max: 100 }),
    citation: check.text(req.body?.citation, 'Citation', { required: false, max: 300 }),
    issuedOn,
    issuedBy: req.user._id,
    issuedByName: req.user.name,
    code: newCode(),
  });
  await notify([intern._id], {
    title: 'You received a certificate',
    message: certificate.title,
    link: '/certificates',
    from: req.user._id,
  });
  res.status(201).json({ certificate: present(certificate) });
});

certificateRoutes.delete('/:id', staff, async (req, res) => {
  const gone = await Certificate.findByIdAndDelete(check.objectId(req.params.id, 'Certificate'));
  if (!gone) throw new check.HttpError(404, 'Certificate not found.');
  res.json({ ok: true });
});
