// Online status, like a chat app: a green dot on the picture, or "Active 5 min ago".
// Only staff load it; for everyone else these components show nothing extra.
import { createContext, useContext } from 'react';
import { useApi } from './api.js';

const PresenceContext = createContext({});
export const usePresence = (id) => useContext(PresenceContext)[id];

export function PresenceProvider({ enabled, children }) {
  const { data } = useApi(enabled ? '/presence' : null, { presence: true });
  return <PresenceContext.Provider value={data?.people ?? {}}>{children}</PresenceContext.Provider>;
}

function ago(date) {
  const minutes = Math.floor((Date.now() - new Date(date)) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return `on ${new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`;
}

export function ActiveStatus({ id }) {
  const person = usePresence(id);
  if (!person) return null;
  return person.online ? (
    <span className="active-status online">Active now</span>
  ) : (
    <span className="active-status">Active {ago(person.lastSeenAt)}</span>
  );
}
