// Every conversation with the backend goes through this file.
import { useCallback, useEffect, useState } from 'react';
import { onChange } from './live.js';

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
    if (res.status === 401 && !url.startsWith('/auth/')) window.dispatchEvent(new Event('logged-out'));
    const error = new Error(data.error || 'Cannot reach the server. Is it running?');
    error.status = res.status;
    throw error;
  }
  return data;
}

// Loads data when a page opens, and again whenever anything changes on the server
// (see live.js). Call reload() to fetch again yourself.
// Use { live: false } where fresh data would disturb someone who is typing.
export function useApi(url, { live = true } = {}) {
  const [state, setState] = useState({ url, data: null, error: '' });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let current = true; // ignore answers that arrive after we moved on
    api(url)
      .then((data) => current && setState({ url, data, error: '' }))
      .catch((e) => {
        // If a refresh fails, keep showing what we already have, unless the
        // item was deleted or we are no longer allowed to see it.
        const gone = e.status === 403 || e.status === 404;
        if (current) setState((old) => (!gone && old.url === url && old.data ? old : { url, data: null, error: e.message }));
      });
    return () => {
      current = false;
    };
  }, [url, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => (live ? onChange(reload) : undefined), [live, reload]);

  // Never show the previous page's data under a new address.
  const fresh = state.url === url;
  return { data: fresh ? state.data : null, error: fresh ? state.error : '', reload };
}
