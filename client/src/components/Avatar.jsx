// A person's picture, or the first letter of their name if they have none.
// Staff also see a green dot on people who are online.
import { usePresence } from '../presence.jsx';

// The "?v=" part changes when the account changes, so a new photo shows at once.
export const photoUrl = (person) => `/api/photos/${person.id}?v=${encodeURIComponent(person.updatedAt ?? '')}`;

// "own" is used for your own picture, which needs no dot.
export default function Avatar({ person, large = false, own = false }) {
  const online = usePresence(person.id)?.online && !own;
  const className = large ? 'avatar large' : 'avatar';
  const picture = person.hasPhoto ? (
    <img className={className} src={photoUrl(person)} alt="" />
  ) : (
    <span className={className} aria-hidden="true">
      {person.name.trim().charAt(0).toUpperCase()}
    </span>
  );
  if (!online) return picture;
  return (
    <span className={large ? 'online-ring large' : 'online-ring'} title="Online now">
      {picture}
      <span className="online-dot" />
      <span className="visually-hidden">Online now</span>
    </span>
  );
}
