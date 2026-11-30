// A person's picture, or the first letter of their name if they have none.

// The "?v=" part changes when the account changes, so a new photo shows at once.
export const photoUrl = (person) => `/api/photos/${person.id}?v=${encodeURIComponent(person.updatedAt ?? '')}`;

export default function Avatar({ person, large = false }) {
  const className = large ? 'avatar large' : 'avatar';
  return person.hasPhoto ? (
    <img className={className} src={photoUrl(person)} alt="" />
  ) : (
    <span className={className} aria-hidden="true">
      {person.name.trim().charAt(0).toUpperCase()}
    </span>
  );
}
