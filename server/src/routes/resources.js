// A shared library of learning links, grouped by topic.
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { Resource } from '../models/Resource.js';
import { TOPICS } from '../topics.js';
import * as check from '../utils/http.js';
import { canRemove } from '../utils/scope.js';

export const resourceRoutes = Router();
resourceRoutes.use(requireLogin);

const staff = requireRole('admin', 'mentor');

resourceRoutes.get('/', requireRole('admin', 'mentor', 'intern'), async (req, res) => {
  const found = await Resource.find().sort({ createdAt: -1 }).lean();
  res.json({
    resources: found.map((r) => ({
      _id: r._id,
      title: r.title,
      topic: r.topic,
      link: r.link,
      note: r.note,
      canDelete: req.user.role !== 'intern' && canRemove(req.user, r),
    })),
  });
});

resourceRoutes.post('/', staff, async (req, res) => {
  const topic = check.text(req.body?.topic, 'Topic');
  if (!TOPICS.includes(topic)) throw new check.HttpError(400, 'Please choose a topic from the list.');
  const link = check.webLink(req.body?.link);
  if (!link) throw new check.HttpError(400, 'Link is required.');
  const resource = await Resource.create({
    topic,
    link,
    title: check.text(req.body?.title, 'Title', { max: 150 }),
    note: check.text(req.body?.note, 'Note', { required: false, max: 500 }),
    createdBy: req.user._id,
  });
  res.status(201).json({ resource });
});

resourceRoutes.delete('/:id', staff, async (req, res) => {
  const found = await Resource.findById(check.objectId(req.params.id, 'Resource'));
  if (!found) throw new check.HttpError(404, 'Resource not found.');
  if (!canRemove(req.user, found)) throw new check.HttpError(403, 'You can only delete resources you added.');
  await found.deleteOne();
  res.json({ ok: true });
});
