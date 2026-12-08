// Web-push notifications are delivered by the browser makers' own services. A subscription
// carries the address of that service, and the server later sends a request to it. If any
// address were accepted, a logged-in person could aim the server at an internal address
// (this is called SSRF), so only the real push services are allowed.
const EXACT = new Set(['fcm.googleapis.com', 'android.googleapis.com', 'web.push.apple.com']);
// A leading dot means "this name and anything under it".
const SUFFIXES = ['.push.services.mozilla.com', '.notify.windows.com', '.push.apple.com'];

export function isPushEndpoint(value) {
  if (typeof value !== 'string' || value.length > 1000) return false;
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) return false;
  const host = url.hostname.toLowerCase();
  return EXACT.has(host) || SUFFIXES.some((suffix) => host.endsWith(suffix));
}
