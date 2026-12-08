import { useState } from 'react';
import { api, useApi } from '../../api.js';
import { ErrorText, Loading, dueText, formValues, useAction, PageHead } from '../../components/ui.jsx';

const CHOICES = [
  ['present', 'Present'],
  ['late', 'Late'],
  ['absent', 'Absent'],
];

// Today in the browser's own time zone, as "YYYY-MM-DD".
const todayText = () => new Date().toLocaleDateString('en-CA');

function SessionForm({ session, interns, onDone, onCancel }) {
  // Active interns, plus anyone already marked in this session.
  const marked = Object.fromEntries((session?.records ?? []).map((r) => [r.intern, r.status]));
  const people = interns.filter((i) => i.active || marked[i.id]);
  const [chosen, setRecords] = useState(marked);
  // In a new session everyone starts as present, including anyone approved just now.
  const records = session ? chosen : { ...Object.fromEntries(people.map((i) => [i.id, 'present'])), ...chosen };
  const action = useAction();

  function submit(event) {
    event.preventDefault();
    const { title, date } = formValues(event.currentTarget);
    action.run(async () => {
      await api(session ? `/attendance/${session._id}` : '/attendance', {
        method: session ? 'PUT' : 'POST',
        body: { title, date, records },
      });
      onDone();
    });
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h2>{session ? 'Edit attendance' : 'New session'}</h2>
      <div className="row">
        <label>
          Session name
          <input name="title" defaultValue={session?.title} maxLength={150} required />
        </label>
        <label>
          Date
          <input type="date" name="date" defaultValue={session?.date ?? todayText()} required />
        </label>
      </div>
      {people.length === 0 && <p className="muted">Add an intern first.</p>}
      {people.map((i) => (
        <fieldset key={i.id}>
          <legend>{i.name}</legend>
          {CHOICES.map(([value, label]) => (
            <label className="check" key={value}>
              <input
                type="radio"
                name={`mark-${i.id}`}
                checked={records[i.id] === value}
                onChange={() => setRecords((r) => ({ ...r, [i.id]: value }))}
              />
              {label}
            </label>
          ))}
        </fieldset>
      ))}
      <ErrorText>{action.error}</ErrorText>
      <div className="actions">
        <button className="btn-save" disabled={action.busy || people.length === 0}>Save attendance</button>
        <button type="button" className="ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function Attendance() {
  const sessions = useApi('/attendance');
  const interns = useApi('/interns');
  // null = closed, 'new' = adding, otherwise the session being edited
  const [editing, setEditing] = useState(null);
  const action = useAction();

  if (!sessions.data || !interns.data) return <Loading error={sessions.error || interns.error} />;

  const done = () => {
    setEditing(null);
    sessions.reload();
  };

  function remove(session) {
    if (!window.confirm(`Delete "${session.title}" and its attendance marks?`)) return;
    action.run(async () => {
      await api(`/attendance/${session._id}`, { method: 'DELETE' });
      done();
    });
  }

  const count = (session, status) => session.records.filter((r) => r.status === status).length;

  return (
    <>
      <PageHead title="Attendance" text="Record who came to each session. The newest is listed first.">
        {!editing && <button className="btn-add" onClick={() => setEditing('new')}>New session</button>}
      </PageHead>
      {editing && (
        <SessionForm
          key={editing === 'new' ? 'new' : editing._id}
          session={editing === 'new' ? null : editing}
          interns={interns.data.interns}
          onDone={done}
          onCancel={() => setEditing(null)}
        />
      )}
      <ErrorText>{action.error}</ErrorText>
      <section className="card table-wrap">
        {sessions.data.sessions.length === 0 ? (
          <p className="muted">No sessions recorded yet.</p>
        ) : (
          <table className="stack">
            <thead>
              <tr>
                <th>Date</th>
                <th>Session</th>
                <th>Present</th>
                <th>Late</th>
                <th>Absent</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {sessions.data.sessions.map((s) => (
                <tr key={s._id}>
                  <td>{dueText(s.date)}</td>
                  <td data-label="Session">{s.title}</td>
                  <td data-label="Present">{count(s, 'present')}</td>
                  <td data-label="Late">{count(s, 'late')}</td>
                  <td data-label="Absent">{count(s, 'absent')}</td>
                  <td data-label="">
                    <div className="actions">
                      <button className="btn-edit" onClick={() => setEditing(s)}>
                        Edit
                      </button>
                      <button className="danger" onClick={() => remove(s)} disabled={action.busy}>
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
