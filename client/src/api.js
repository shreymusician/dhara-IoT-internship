// Every conversation with the backend goes through this file.
import { useCallback, useEffect, useState } from 'react';

export async function api(url, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`/api${url}`, {
      method,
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

// How often "live" pages ask the server for fresh data.
const REFRESH_MS = 10000;

// Loads data when a page opens. Call reload() after you change something.
// With { live: true } it also refreshes by itself, so new sign-ups and
// submissions appear without reloading the page.
export function useApi(url, { live = false } = {}) {
  const [state, setState] = useState({ url, data: null, error: '' });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let current = true; // ignore answers that arrive after we moved on
    api(url)
      .then((data) => current && setState({ url, data, error: '' }))
      .catch((e) => {
        // If a refresh fails, keep showing what we already have.
        if (current) setState((old) => (old.url === url && old.data ? old : { url, data: null, error: e.message }));
      });
    return () => {
      current = false;
    };
  }, [url, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (!live) return undefined;
    // Only while the page is actually being looked at.
    const refresh = () => document.visibilityState === 'visible' && reload();
    const timer = setInterval(refresh, REFRESH_MS);
    // Refresh straight away when someone switches back to the tab or phone browser.
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [live, reload]);

  // Never show the previous page's data under a new address.
  const fresh = state.url === url;
  return { data: fresh ? state.data : null, error: fresh ? state.error : '', reload };
}
