// A shared library of learning material, grouped by topic: web links and uploaded files
// (PDFs, images, documents, slides, spreadsheets, text and zip files).
import express, { Router } from 'express';
import { requireLogin, requireRole } from '../middleware/auth.js';
import { Resource } from '../models/Resource.js';
import { ResourceFile } from '../models/ResourceFile.js';
import { TOPICS } from '../topics.js';
import { MAX_FILE_BYTES, MAX_LIBRARY_BYTES, disposition, inspect } from '../utils/files.js';
import * as check from '../utils/http.js';
import { canRemove } from '../utils/scope.js';

export const resourceRoutes = Router();
resourceRoutes.use(requireLogin);

const staff = requireRole('admin', 'mentor');
const everyone = requireRole('admin', 'mentor', 'intern');

const topicOf = (value) => {
  const topic = check.text(value, 'Topic');
  if (!TOPICS.includes(topic)) throw new check.HttpError(400, 'Please choose a topic from the list.');
  return topic;
};

resourceRoutes.get('/', everyone, async (req, res) => {
  const found = await Resource.find().sort({ createdAt: -1 }).lean();
  res.json({
    resources: found.map((r) => ({
      _id: r._id,
      title: r.title,
      topic: r.topic,
      link: r.link,
      note: r.note,
      file: r.file?.name
        ? { name: r.file.name, kind: r.file.kind, size: r.file.size, inline: Boolean(r.file.inline), isImage: r.file.type?.startsWith('image/') }
        : null,
      createdAt: r.createdAt,
      canDelete: req.user.role !== 'intern' && canRemove(req.user, r),
    })),
  });
});

// A web link only.
resourceRoutes.post('/', staff, async (req, res) => {
  const link = check.webLink(req.body?.link);
  if (!link) throw new check.HttpError(400, 'Link is required.');
  const resource = await Resource.create({
    topic: topicOf(req.body?.topic),
    link,
    title: check.text(req.body?.title, 'Title', { max: 150 }),
    note: check.text(req.body?.note, 'Note', { required: false, max: 500 }),
    createdBy: req.user._id,
  });
  res.status(201).json({ resource });
});

// A file. The file's own bytes are the request body; the title, topic and note travel
// in the "X-Resource" header as URL-encoded JSON. The body is only read after the
// person has been checked, so strangers cannot make the server swallow big uploads.
const receive = (req, res, next) =>
  express.raw({ type: () => true, limit: MAX_FILE_BYTES })(req, res, (error) =>
    next(error?.status === 413 ? new check.HttpError(413, 'That file is too big. The limit is 10 MB.') : error),
  );

resourceRoutes.post('/file', staff, receive, async (req, res) => {
  let details;
  try {
    details = JSON.parse(decodeURIComponent(req.get('x-resource') ?? ''));
  } catch {
    throw new check.HttpError(400, 'Please fill in the title and topic.');
  }
  const topic = topicOf(details?.topic);
  const title = check.text(details?.title, 'Title', { max: 150 });
  const note = check.text(details?.note, 'Note', { required: false, max: 500 });
  const link = check.webLink(details?.link);
  const found = inspect(details?.filename, req.body);

  const [{ total = 0 } = {}] = await Resource.aggregate([{ $group: { _id: null, total: { $sum: '$file.size' } } }]);
  if (total + req.body.length > MAX_LIBRARY_BYTES) {
    throw new check.HttpError(507, 'The resource library is full. Please delete some old files first.');
  }

  const resource = await Resource.create({
    topic,
    title,
    note,
    link,
    file: { name: found.name, kind: found.kind, type: found.type, inline: found.inline, size: req.body.length },
    createdBy: req.user._id,
  });
  try {
    await ResourceFile.create({ resource: resource._id, data: req.body });
  } catch (error) {
    await resource.deleteOne(); // never leave a resource without its file
    throw error;
  }
  res.status(201).json({ resource });
});

// Opens or downloads the file. Pictures and PDFs open in the page; everything else
// downloads. The browser is told not to guess the type, so a file can never turn into
// a web page.
resourceRoutes.get('/:id/file', everyone, async (req, res) => {
  const resource = await Resource.findById(check.objectId(req.params.id, 'File'));
  if (!resource?.file?.name) throw new check.HttpError(404, 'File not found.');
  const stored = await ResourceFile.findOne({ resource: resource._id }).select('+data');
  if (!stored) throw new check.HttpError(404, 'File not found.');
  const open = resource.file.inline && req.query.download !== '1';
  res
    .set({
      'Content-Type': resource.file.type,
      'Content-Disposition': disposition(open ? 'inline' : 'attachment', resource.file.name),
      'Content-Length': stored.data.length,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-cache',
    })
    .send(stored.data);
});

resourceRoutes.delete('/:id', staff, async (req, res) => {
  const found = await Resource.findById(check.objectId(req.params.id, 'Resource'));
  if (!found) throw new check.HttpError(404, 'Resource not found.');
  if (!canRemove(req.user, found)) throw new check.HttpError(403, 'You can only delete resources you added.');
  await ResourceFile.deleteOne({ resource: found._id });
  await found.deleteOne();
  res.json({ ok: true });
});
