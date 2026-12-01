import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, useApi } from '../../api.js';
import AssignmentForm from '../../components/AssignmentForm.jsx';
import { Loading, ProgressBar, dueText, PageHead } from '../../components/ui.jsx';

export default function Assignments() {
  const { data, error, reload } = useApi('/assignments');
  const [adding, setAdding] = useState(false);

  async function create(body) {
    await api('/assignments', { method: 'POST', body });
    setAdding(false);
    reload();
  }

  if (!data) return <Loading error={error} />;

  return (
    <>
      <PageHead title="Assignments" text="Open an assignment to see who has handed it in.">
        {!adding && <button onClick={() => setAdding(true)}>+ New assignment</button>}
      </PageHead>
      {adding && <AssignmentForm submitLabel="Create and assign" onSave={create} onCancel={() => setAdding(false)} />}
      {data.assignments.length === 0 && <p className="muted">No assignments yet.</p>}
      <div className="grid">
        {data.assignments.map((a) => (
          <Link to={`/assignments/${a.id}`} className="card item" key={a.id}>
            <span className="topic">{a.topic}</span>
            <h2>{a.title}</h2>
            <span className="muted">{dueText(a.dueDate)}</span>
            <ProgressBar counts={a.counts} />
          </Link>
        ))}
      </div>
    </>
  );
}
