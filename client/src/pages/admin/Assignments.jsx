import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, apiUploadFile, useApi } from '../../api.js';
import AssignmentForm from '../../components/AssignmentForm.jsx';
import Sender from '../../components/Sender.jsx';
import { Loading, ProgressBar, dueText, PageHead } from '../../components/ui.jsx';

export default function Assignments() {
  const { data, error, reload } = useApi('/assignments');
  const [adding, setAdding] = useState(false);

  const [notice, setNotice] = useState('');

  async function create(body, files = []) {
    const { assignment } = await api('/assignments', { method: 'POST', body });
    // The assignment exists now, so a failed file must not stop the form from closing.
    const failed = [];
    for (const file of files) {
      try {
        await apiUploadFile(`/assignments/${assignment.id}/files`, file, {});
      } catch (error) {
        failed.push(`${file.name} (${error.message})`);
      }
    }
    setNotice(failed.length ? `Assignment created, but these files were not attached: ${failed.join('; ')}. Open it to try again.` : '');
    setAdding(false);
    reload();
  }

  if (!data) return <Loading error={error} />;

  return (
    <>
      <PageHead title="Assignments" text="Open an assignment to see who has handed it in.">
        {!adding && <button className="btn-add" onClick={() => setAdding(true)}>New assignment</button>}
      </PageHead>
      {adding && <AssignmentForm submitLabel="Create and assign" onSave={create} onCancel={() => setAdding(false)} />}
      {notice && <p className="notice" role="status">{notice}</p>}
      {data.assignments.length === 0 && <p className="muted">No assignments yet.</p>}
      <div className="grid">
        {data.assignments.map((a) => (
          <Link to={`/assignments/${a.id}`} className="card item" key={a.id}>
            <span className="topic">{a.topic}</span>
            <h2>{a.title}</h2>
            <span className="muted">
              {dueText(a.dueDate)}
              {a.fileCount > 0 && ` · ${a.fileCount} ${a.fileCount === 1 ? 'file' : 'files'}`}
            </span>
            <Sender person={a.sender} prefix="Set by" />
            <ProgressBar counts={a.counts} />
          </Link>
        ))}
      </div>
    </>
  );
}
