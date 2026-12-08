// The notification list: posts from staff to everyone plus personal alerts, newest first.
// Also where a phone or browser signs up for (or leaves) push notifications.
import { Router } from 'express';
import { requireLogin } from '../middleware/auth.js';
import { isPushEndpoint } from '../utils/pushHosts.js';
import { Announcement } from '../models/Announcement.js';
import { Notification } from '../models/Notification.js';
import { PushSubscription } from '../models/PushSubscription.js';
import { User } from '../models/User.js';
import { config } from '../config.js';
import * as check from '../utils/http.js';
import { canRemove } from '../utils/scope.js';
import { pushEnabled } from '../utils/notify.js';
import { SENDER_FIELDS, senderOf, sendersFor } from '../utils/sender.js';

export const notificationRoutes = Router();
// Applicants who are still waiting may read nothing here, but logged-in staff, interns
// and mentors all may. Applicants have their own status page.
notificationRoutes.use(requireLogin, (req, res, next) => {
  if (req.user.status() !== 'approved') throw new check.HttpError(403, 'Your account does not have access yet.');
  next();
});

const LIMIT = 50;
const MAX_DEVICES = 10;

// The first time someone opens this, everything older counts as already seen,
// so a long-time user is not greeted by hundreds of "unread" items.
async function seenAt(user) {
  if (user.notificationsSeenAt) return user.notificationsSeenAt;
  const now = new Date();
  await User.updateOne({ _id: user._id, notificationsSeenAt: null }, { notificationsSeenAt: now });
  return now;
}

async function unreadCount(user, since) {
  const [alerts, posts] = await Promise.all([
    Notification.countDocuments({ user: user._id, createdAt: { $gt: since } }),
    Announcement.countDocuments({ createdAt: { $gt: since }, createdBy: { $ne: user._id } }),
  ]);
  return alerts + posts;
}

notificationRoutes.get('/', async (req, res) => {
  const since = await seenAt(req.user);
  const [alerts, posts] = await Promise.all([
    Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(LIMIT).lean(),
    Announcement.find().sort({ createdAt: -1 }).limit(LIMIT).populate('createdBy', SENDER_FIELDS).lean(),
  ]);
  const senderFor = await sendersFor(alerts.map((a) => a.from));
  const items = [
    ...alerts.map((a) => ({
      id: String(a._id), kind: 'alert', title: a.title, message: a.message, link: a.link,
      createdAt: a.createdAt, author: '', sender: senderFor(a.from), canDelete: false, unread: a.createdAt > since,
    })),
    ...posts.map((p) => ({
      id: String(p._id), kind: 'post', title: p.title, message: p.message, link: '',
      createdAt: p.createdAt, author: p.createdBy?.name ?? '', sender: senderOf(p.createdBy),
      canDelete: req.user.role !== 'intern' && canRemove(req.user, { createdBy: p.createdBy?._id }),
      unread: p.createdAt > since && String(p.createdBy?._id) !== req.user.id,
    })),
  ]
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, LIMIT);
  res.json({ items, unread: items.filter((i) => i.unread).length });
});

// Just the number, for the badge on the menu.
notificationRoutes.get('/unread', async (req, res) => {
  res.json({ unread: await unreadCount(req.user, await seenAt(req.user)) });
});

notificationRoutes.post('/read', async (req, res) => {
  await User.updateOne({ _id: req.user._id }, { notificationsSeenAt: new Date() });
  res.json({ ok: true });
});

// Is push available on this server, and what public key should the browser use?
notificationRoutes.get('/push', async (req, res) => {
  res.json({ enabled: pushEnabled, key: pushEnabled ? config.push.publicKey : '' });
});

notificationRoutes.post('/push', async (req, res) => {
  if (!pushEnabled) throw new check.HttpError(503, 'Push notifications are not set up on this server.');
  const { endpoint, keys } = req.body ?? {};
  if (!isPushEndpoint(endpoint)) {
    throw new check.HttpError(400, 'That device cannot receive push notifications.');
  }
  if (typeof keys?.p256dh !== 'string' || typeof keys?.auth !== 'string') {
    throw new check.HttpError(400, 'That device cannot receive push notifications.');
  }
  // One person only needs a few devices; this stops the list from growing without limit.
  if (!(await PushSubscription.exists({ endpoint })) && (await PushSubscription.countDocuments({ user: req.user._id })) >= MAX_DEVICES) {
    throw new check.HttpError(400, 'You have registered too many devices. Remove one first.');
  }
  // A device belongs to whoever signed in on it last.
  await PushSubscription.findOneAndUpdate(
    { endpoint },
    { user: req.user._id, endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } },
    { upsert: true },
  );
  res.status(201).json({ ok: true });
});

notificationRoutes.delete('/push', async (req, res) => {
  const { endpoint } = req.body ?? {};
  if (typeof endpoint === 'string') await PushSubscription.deleteOne({ endpoint, user: req.user._id });
  res.json({ ok: true });
});
