// Used on the Announcements page and on the intern's home screen.
export default function AnnouncementList({ items, onDelete, busy }) {
  return items.map((item) => (
    <article className="card announcement" key={item._id}>
      <h2>{item.title}</h2>
      <p className="muted small">
        {item.author && `${item.author} · `}
        {new Date(item.createdAt).toLocaleString('en-IN')}
      </p>
      <p className="pre">{item.message}</p>
      {onDelete && item.canDelete && (
        <button className="danger" onClick={() => onDelete(item)} disabled={busy}>
          Delete
        </button>
      )}
    </article>
  ));
}
