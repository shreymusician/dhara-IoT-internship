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
    throw new Error(data.error || 'Cannot reach the server. Is it running?');
  }
  return data;
}

// Loads data when a page opens. Call reload() after you change something.
export function useApi(url) {
  const [state, setState] = useState({ url, data: null, error: '' });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let current = true; // ignore answers that arrive after we moved on
    api(url)
      .then((data) => current && setState({ url, data, error: '' }))
      .catch((e) => current && setState({ url, data: null, error: e.message }));
    return () => {
      current = false;
    };
  }, [url, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  // Never show the previous page's data under a new address.
  const fresh = state.url === url;
  return { data: fresh ? state.data : null, error: fresh ? state.error : '', reload };
}
