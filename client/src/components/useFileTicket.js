// File links carry a short-lived ticket, so they still open when a phone hands them to
// another browser or app. Returns a function that adds the ticket to a file's address.
import { useEffect, useState } from 'react';
import { api } from '../api.js';

const REFRESH_MS = 4 * 60 * 1000; // well inside the ticket's life

export function useFileTicket() {
  const [ticket, setTicket] = useState('');

  useEffect(() => {
    let live = true;
    const fetchTicket = () =>
      api('/auth/file-ticket')
        .then((data) => live && setTicket(data.ticket))
        .catch(() => {}); // without a ticket the link still works inside the app
    // Coming back to the app after a while: the old ticket may have run out.
    const onReturn = () => document.visibilityState === 'visible' && fetchTicket();

    fetchTicket();
    const timer = setInterval(fetchTicket, REFRESH_MS);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, []);

  return (url) => (ticket ? `${url}${url.includes('?') ? '&' : '?'}ticket=${ticket}` : url);
}
