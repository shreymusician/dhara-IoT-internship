// Cohort Admin only: add and manage mentors.
import { useState } from 'react';
import { api, useApi } from '../../api.js';
import Avatar from '../../components/Avatar.jsx';
import { ErrorText, Loading, TempPassword, formValues, useAction } from '../../components/ui.jsx';

export default function Mentors() {
  const { data, error, reload } = useApi('/mentors', { live: true });
  // null = closed, 'new' = adding, otherwise the mentor being edited
  const [editing, setEditing] = useState(null);
  const [temp, setTemp] = useState(null);
  const action = useAction();

  if (!data) return <Loading error={error} />;
  const adding = editing === 'new';

  function save(event) {
    event.preventDefault();
    const body = formValues(event.currentTarget);
    action.run(async () => {
      if (adding) {
        const result = await api('/mentors', { method: 'POST', body });
        setTemp({ email: result.mentor.email, password: result.tempPassword });
      } else {
        await api(`/mentors/${editing.id}`, { method: 'PATCH', body });
      }
      setEditing(null);
      reload();
    });
  }

  function toggleActive(mentor) {
    if (mentor.active && !window.confirm(`Deactivate ${mentor.name}? They will lose access.`)) return;
    action.run(async () => {
      await api(`/mentors/${mentor.id}`, { method: 'PATCH', body: { active: !mentor.active } });
      reload();
    });
  }

  function resetPassword(mentor) {
    if (!window.confirm(`Reset the password for ${mentor.name}?`)) return;
    action.run(async () => {
      const result = await api(`/mentors/${mentor.id}/reset-password`, { method: 'POST' });
      setTemp({ email: mentor.email, password: result.tempPassword });
    });
  }

  return (
    <>
      <div className="page-head">
        <h1>Mentors</h1>
        {!editing && <button onClick={() => setEditing('new')}>+ Add mentor</button>}
      </div>
      {temp && <TempPassword info={temp} onClose={() => setTemp(null)} />}
      {editing && (
        <form className="card form" onSubmit={save} key={adding ? 'new' : editing.id}>
          <h2>{adding ? 'New mentor' : `Edit ${editing.name}`}</h2>
          <div className="row">
            <label>
              Full name
              <input name="name" defaultValue={editing.name} maxLength={100} required />
            </label>
            <label>
              Email (used to log in)
              <input type="email" name="email" defaultValue={editing.email} required />
            </label>
          </div>
          <div className="actions">
            <button disabled={action.busy}>{adding ? 'Add mentor' : 'Save changes'}</button>
            <button type="button" className="ghost" onClick={() => setEditing(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      <ErrorText>{action.error}</ErrorText>
      <section className="card">
        {data.mentors.length === 0 ? (
          <p className="muted">No mentors yet. Add one, then assign interns to them from the Interns page.</p>
        ) : (
          <ul className="list">
            {data.mentors.map((m) => (
              <li key={m.id}>
                <div className="name-cell">
                  <Avatar person={m} />
                  <div>
                    <strong>
                      {m.name} {!m.active && <span className="badge overdue">Deactivated</span>}
                    </strong>
                    <span className="muted">{m.email}</span>
                    <span className="muted">
                      {m.internCount} intern{m.internCount === 1 ? '' : 's'}
                    </span>
                  </div>
                </div>
                <span className="actions">
                  <button className="ghost" onClick={() => setEditing(m)}>
                    Edit
                  </button>
                  <button className="ghost" onClick={() => resetPassword(m)} disabled={action.busy}>
                    Reset password
                  </button>
                  <button className="danger" onClick={() => toggleActive(m)} disabled={action.busy}>
                    {m.active ? 'Deactivate' : 'Reactivate'}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
