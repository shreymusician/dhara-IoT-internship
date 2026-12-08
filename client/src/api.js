// Every conversation with the backend goes through this file.
import { useCallback, useEffect, useRef, useState } from 'react';
import { onChange, onPresence } from './live.js';

export async function api(url, { method = 'GET', body, keepalive } = {}) {
  let res;
  try {
    res = await fetch(`/api${url}`, {
      method,
      keepalive,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Cannot reach the server. Is it running?');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // The login expired: tell the app to show the login page.
    if (res.status === 401 && !url.startsWith('/auth/') && !url.startsWith('/checkin/')) window.dispatchEvent(new Event('logged-out'));
    const error = new Error(data.error || 'Cannot reach the server. Is it running?');
    error.status = res.status;
    throw error;
  }
  return data;
}

// Sends a file as it is (not as JSON). The details travel in a header, see routes/resources.js.
export async function apiUploadFile(url, file, details) {
  let res;
  try {
    res = await fetch(`/api${url}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Resource': encodeURIComponent(JSON.stringify({ ...details, filename: file.name })),
      },
      body: file,
    });
  } catch {
    throw new Error('Cannot reach the server. Is it running?');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) window.dispatchEvent(new Event('logged-out'));
    const error = new Error(data.error || 'The upload did not work. Please try again.');
    error.status = res.status;
    throw error;
  }
  return data;
}

// Loads data when a page opens, and again whenever anything changes on the server
// (see live.js). Call reload() to fetch again yourself.
// Use { live: false } where fresh data would disturb someone who is typing.
// { presence: true } also refreshes when someone comes online or goes offline.
export function useApi(url, { live = true, presence = false } = {}) {
  const [state, setState] = useState({ url, data: null, error: '' });
  const [version, setVersion] = useState(0);

  // Requests are numbered. An answer is used unless a newer one is already shown, so
  // a quick run of changes never keeps the screen waiting for the very last one.
  const asked = useRef(0);
  const shown = useRef(0);
  const wanted = useRef(url);

  useEffect(() => {
    wanted.current = url;
    if (!url) return; // nothing to load for this person
    const number = ++asked.current;
    // Ignore answers for a page we have left, or older than what is on screen.
    const useful = () => wanted.current === url && number > shown.current;
    api(url)
      .then((data) => {
        if (!useful()) return;
        shown.current = number;
        setState({ url, data, error: '' });
      })
      .catch((e) => {
        if (!useful()) return;
        shown.current = number;
        // If a refresh fails, keep showing what we already have, unless the
        // item was deleted or we are no longer allowed to see it.
        const gone = e.status === 403 || e.status === 404;
        setState((old) => (!gone && old.url === url && old.data ? old : { url, data: null, error: e.message }));
      });
  }, [url, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => (live ? onChange(reload) : undefined), [live, reload]);
  useEffect(() => (presence ? onPresence(reload) : undefined), [presence, reload]);

  // Never show the previous page's data under a new address.
  const fresh = state.url === url;
  return { data: fresh ? state.data : null, error: fresh ? state.error : '', reload };
}
