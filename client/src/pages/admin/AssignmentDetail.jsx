import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, useApi } from '../../api.js';
import AssignmentForm from '../../components/AssignmentForm.jsx';
import Attachments from '../../components/Attachments.jsx';
import Sender from '../../components/Sender.jsx';
import { ErrorText, Loading, StatusBadge, dueText, useAction } from '../../components/ui.jsx';

export default function AssignmentDetail() {
  const { id } = useParams();
  const { data, error, reload } = useApi(`/assignments/${id}`);
  const [editing, setEditing] = useState(false);
  const action = useAction();
  const navigate = useNavigate();

  if (!data) return <Loading error={error} />;
  const { assignment, interns, canEdit, files } = data;

  async function save(body) {
    await api(`/assignments/${id}`, { method: 'PATCH', body });
    setEditing(false);
    reload();
  }

  function remove() {
    const sure = window.confirm(
      `Delete "${assignment.title}"? All submissions and feedback for it will be permanently removed.`,
    );
    if (!sure) return;
    action.run(async () => {
      await api(`/assignments/${id}`, { method: 'DELETE' });
      navigate('/assignments');
    });
  }

  return (
    <>
      <Link to="/assignments" className="back"><ArrowLeft size={16} className="ico" aria-hidden="true" /> All assignments</Link>
      {editing ? (
        <AssignmentForm initial={assignment} submitLabel="Save changes" onSave={save} onCancel={() => setEditing(false)} />
      ) : (
        <section className="card">
          <span className="topic">{assignment.topic}</span>
          <h1>{assignment.title}</h1>
          <p className="muted">{dueText(assignment.dueDate)}</p>
          <p className="sender-line">
            <Sender person={assignment.sender} prefix="Set by" />
          </p>
          <p className="pre">{assignment.description}</p>
          <ErrorText>{action.error}</ErrorText>
          {canEdit ? (
            <div className="actions">
              <button className="btn-edit" onClick={() => setEditing(true)}>Edit</button>
              <button className="danger" onClick={remove} disabled={action.busy}>
                Delete
              </button>
            </div>
          ) : (
            <p className="muted small">Only the Cohort Admin or the person who created it can change this assignment.</p>
          )}
        </section>
      )}
      <Attachments base={`/assignments/${id}`} files={files} canEdit={canEdit} onChange={reload} />
      <section className="card table-wrap">
        <h2>Assigned interns</h2>
        <table className="stack">
          <thead>
            <tr>
              <th>Intern</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {interns.map((i) => (
              <tr key={i.id}>
                <td>
                  <Link to={`/interns/${i.id}`}>{i.name}</Link>
                </td>
                <td data-label="Status">
                  <StatusBadge status={i.status} />
                </td>
                <td data-label="">{i.submissionId && <Link to={`/submissions/${i.submissionId}`}>Open work</Link>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
