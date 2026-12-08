// Sends an alert to people: it is saved in their list and, if their phone or browser
// agreed to it, pushed to the device. A failure here never breaks the action that
// caused it (for example approving someone), so every function swallows its errors.
import { sendNotification, setVapidDetails } from 'web-push';
import { config } from '../config.js';
import { Notification } from '../models/Notification.js';
import { PushSubscription } from '../models/PushSubscription.js';
import { User } from '../models/User.js';

export const pushEnabled = Boolean(config.push.publicKey && config.push.privateKey);
if (pushEnabled) setVapidDetails(config.push.subject, config.push.publicKey, config.push.privateKey);

const short = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const unique = (ids) => [...new Set(ids.map(String))];

// Everyone who can use the internship right now, except the people in "except".
export async function everyoneIds(except = []) {
  const skip = new Set(except.map(String));
  const people = await User.find({ active: true, pending: false }).select('_id').lean();
  return people.map((p) => String(p._id)).filter((id) => !skip.has(id));
}

export async function staffIds(except = []) {
  const skip = new Set(except.map(String));
  const people = await User.find({ role: { $in: ['admin', 'mentor'] }, active: true, pending: false })
    .select('_id')
    .lean();
  return people.map((p) => String(p._id)).filter((id) => !skip.has(id));
}

// Pushes to every device of these people. Devices the push service has forgotten are removed.
export async function pushTo(userIds, { title, message = '', link = '/notifications' }) {
  if (!pushEnabled || userIds.length === 0) return;
  try {
    const devices = await PushSubscription.find({ user: { $in: unique(userIds) } }).lean();
    const body = JSON.stringify({ title: short(title, 80), message: short(message, 140), link });
    await Promise.allSettled(
      devices.map(async (device) => {
        try {
          await sendNotification({ endpoint: device.endpoint, keys: device.keys }, body, { TTL: 86400 });
        } catch (error) {
          if ([404, 410].includes(error.statusCode)) await PushSubscription.deleteOne({ _id: device._id });
          else console.error('Push failed:', error.statusCode ?? error.message);
        }
      }),
    );
  } catch (error) {
    console.error('Push failed:', error.message);
  }
}

// An alert for each person in the list, and a push to their devices.
export async function notify(userIds, { title, message = '', link = '/notifications', from = null }) {
  try {
    const ids = unique(userIds);
    if (ids.length === 0) return;
    await Notification.insertMany(ids.map((user) => ({ user, title, message, link, from })));
    pushTo(ids, { title, message, link });
  } catch (error) {
    console.error('Could not save notification:', error.message);
  }
}
