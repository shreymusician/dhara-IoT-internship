// Push notifications: the phone or browser agrees once, then the server can wake it up
// even when the app is closed. Browsers only allow this on HTTPS or localhost.
import { api } from './api.js';

export const pushSupported = () =>
  window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

// The key from the server comes as text; the browser wants bytes.
function keyBytes(text) {
  const padded = (text + '='.repeat((4 - (text.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

export async function registerWorker() {
  if (!pushSupported()) return null;
  return navigator.serviceWorker.register('/sw.js');
}

async function subscription() {
  const registration = await navigator.serviceWorker.getRegistration();
  return registration ? registration.pushManager.getSubscription() : null;
}

// "on", "off", "blocked" (the person said no), or "unsupported".
export async function pushState() {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return (await subscription()) ? 'on' : 'off';
}

export async function enablePush() {
  const { enabled, key } = await api('/notifications/push');
  if (!enabled) throw new Error('Push notifications are not set up on this server yet.');
  if ((await Notification.requestPermission()) !== 'granted') {
    throw new Error('Notifications are blocked. Allow them for this site in your browser settings.');
  }
  await registerWorker();
  const registration = await navigator.serviceWorker.ready;
  const device =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
  await api('/notifications/push', { method: 'POST', body: device.toJSON() });
}

export async function disablePush() {
  const device = await subscription();
  if (!device) return;
  await api('/notifications/push', { method: 'DELETE', body: { endpoint: device.endpoint } });
  await device.unsubscribe();
}

// After logging in: make sure this device is attached to the person who is logged in now.
export async function syncPush() {
  try {
    if (!pushSupported() || Notification.permission !== 'granted') return;
    await registerWorker();
    const device = await subscription();
    if (device) await api('/notifications/push', { method: 'POST', body: device.toJSON() });
  } catch {
    // Push is a bonus; the app works without it.
  }
}

// Before logging out: this device should stop receiving this person's notifications.
export async function forgetDevice() {
  try {
    if (!pushSupported()) return;
    const device = await subscription();
    if (device) await api('/notifications/push', { method: 'DELETE', body: { endpoint: device.endpoint } });
  } catch {
    // Logging out matters more than this.
  }
}
