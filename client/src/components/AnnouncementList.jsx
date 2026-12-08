// Used on the Announcements page and on the intern's home screen.
import Sender from './Sender.jsx';
import { dateTimeText } from './ui.jsx';

export default function AnnouncementList({ items, onDelete, busy }) {
  return items.map((item) => (
    <article className="card announcement" key={item._id}>
      <h2>{item.title}</h2>
      <p className="sender-line">
        <Sender person={item.sender} prefix="Posted by" when={dateTimeText(item.createdAt)} />
      </p>
      <p className="pre">{item.message}</p>
      {onDelete && item.canDelete && (
        <button className="danger quiet" onClick={() => onDelete(item)} disabled={busy}>
          Delete
        </button>
      )}
    </article>
  ));
}
