// Learning links, grouped by topic. Staff add them, everyone can open them.
import { api, useApi } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorText, Loading, formValues, useAction } from '../components/ui.jsx';
import { isStaff } from '../roles.js';

export default function Resources() {
  const canAdd = isStaff(useAuth().user);
  const topics = useApi('/topics');
  const { data, error, reload } = useApi('/resources');
  const action = useAction();

  function add(event) {
    event.preventDefault();
    const form = event.currentTarget;
    action.run(async () => {
      await api('/resources', { method: 'POST', body: formValues(form) });
      form.reset();
      reload();
    });
  }

  function remove(item) {
    if (!window.confirm(`Delete the resource "${item.title}"?`)) return;
    action.run(async () => {
      await api(`/resources/${item._id}`, { method: 'DELETE' });
      reload();
    });
  }

  if (!data || !topics.data) return <Loading error={error || topics.error} />;

  const groups = topics.data.topics
    .map((topic) => [topic, data.resources.filter((r) => r.topic === topic)])
    .filter(([, items]) => items.length > 0);

  return (
    <>
      <h1>Learning resources</h1>
      {canAdd && (
        <form className="card form" onSubmit={add}>
          <div className="row">
            <label>
              Title
              <input name="title" maxLength={150} required />
            </label>
            <label>
              Topic
              <select name="topic" defaultValue="" required>
                <option value="" disabled>
                  Choose a topic
                </option>
                {topics.data.topics.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Link
            <input type="url" name="link" placeholder="https://" maxLength={500} required />
          </label>
          <label>
            Note (optional)
            <input name="note" maxLength={500} />
          </label>
          <div className="actions">
            <button disabled={action.busy}>Add resource</button>
          </div>
        </form>
      )}
      <ErrorText>{action.error}</ErrorText>
      {groups.length === 0 && <p className="muted">No resources yet.</p>}
      {groups.map(([topic, items]) => (
        <section className="card" key={topic}>
          <h2>{topic}</h2>
          <ul className="list">
            {items.map((r) => (
              <li key={r._id}>
                <div>
                  <a href={r.link} target="_blank" rel="noreferrer noopener">
                    {r.title}
                  </a>
                  {r.note && <span className="muted">{r.note}</span>}
                </div>
                {r.canDelete && (
                  <button className="danger" onClick={() => remove(r)} disabled={action.busy}>
                    Delete
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
