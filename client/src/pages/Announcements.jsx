// Everyone reads announcements. Staff can also post, and delete their own.
import { useState } from 'react';
import { api, useApi } from '../api.js';
import { useAuth } from '../auth.jsx';
import AnnouncementList from '../components/AnnouncementList.jsx';
import { isStaff } from '../roles.js';
import { ErrorText, Loading, formValues, useAction, PageHead } from '../components/ui.jsx';

export default function Announcements() {
  const { user } = useAuth();
  const { data, error, reload } = useApi('/announcements');
  const action = useAction();
  const [adding, setAdding] = useState(false);

  function post(event) {
    event.preventDefault();
    const form = event.currentTarget;
    action.run(async () => {
      await api('/announcements', { method: 'POST', body: formValues(form) });
      form.reset();
      setAdding(false);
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
      <PageHead title="Announcements" text="News for everyone in the internship, newest first.">
        {isStaff(user) && !adding && <button onClick={() => setAdding(true)}>+ New announcement</button>}
      </PageHead>
      {adding && (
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
            <button disabled={action.busy}>Post to everyone</button>
            <button type="button" className="ghost" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      <ErrorText>{action.error}</ErrorText>
      {data.announcements.length === 0 && <p className="muted">No announcements yet.</p>}
      <AnnouncementList items={data.announcements} onDelete={remove} busy={action.busy} />
    </>
  );
}
