// Everyone reads announcements. Mentors can also post and delete them.
import { api, useApi } from '../api.js';
import { useAuth } from '../auth.jsx';
import AnnouncementList from '../components/AnnouncementList.jsx';
import { ErrorText, Loading, formValues, useAction } from '../components/ui.jsx';

export default function Announcements() {
  const isAdmin = useAuth().user.role === 'admin';
  const { data, error, reload } = useApi('/announcements');
  const action = useAction();

  function post(event) {
    event.preventDefault();
    const form = event.currentTarget;
    action.run(async () => {
      await api('/announcements', { method: 'POST', body: formValues(form) });
      form.reset();
      reload();
    });
  }

  function remove(item) {
    if (!window.confirm(`Delete the announcement "${item.title}"?`)) return;
    action.run(async () => {
      await api(`/announcements/${item._id}`, { method: 'DELETE' });
      reload();
    });
  }

  if (!data) return <Loading error={error} />;

  return (
    <>
      <h1>Announcements</h1>
      {isAdmin && (
        <form className="card form" onSubmit={post}>
          <label>
            Title
            <input name="title" maxLength={150} required />
          </label>
          <label>
            Message
            <textarea name="message" rows={4} maxLength={3000} required />
          </label>
          <div className="actions">
            <button disabled={action.busy}>Post to all interns</button>
          </div>
        </form>
      )}
      <ErrorText>{action.error}</ErrorText>
      {data.announcements.length === 0 && <p className="muted">No announcements yet.</p>}
      <AnnouncementList items={data.announcements} onDelete={isAdmin ? remove : undefined} busy={action.busy} />
    </>
  );
}
