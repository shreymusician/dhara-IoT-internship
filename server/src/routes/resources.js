// Learning links grouped by topic.
import { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { Resource } from '../models/Resource.js';
import { TOPICS } from '../topics.js';
import * as check from '../utils/http.js';

export const resourceRoutes = Router();
resourceRoutes.use(requireLogin);

resourceRoutes.get('/', requireRole('admin', 'intern'), async (req, res) => {
  const resources = await Resource.find().sort({ createdAt: -1 }).select('title topic link note').lean();
  res.json({ resources });
});

resourceRoutes.post('/', requireRole('admin'), async (req, res) => {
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

resourceRoutes.delete('/:id', requireRole('admin'), async (req, res) => {
  const removed = await Resource.findByIdAndDelete(check.objectId(req.params.id, 'Resource'));
  if (!removed) throw new check.HttpError(404, 'Resource not found.');
  res.json({ ok: true });
});
