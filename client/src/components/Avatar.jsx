// A person's picture, or the first letter of their name if they have none.
export default function Avatar({ person, large = false }) {
  const className = large ? 'avatar large' : 'avatar';
  return person.hasPhoto ? (
    <img className={className} src={`/api/photos/${person.id}`} alt="" />
  ) : (
    <span className={className} aria-hidden="true">
      {person.name.trim().charAt(0).toUpperCase()}
    </span>
  );
}
