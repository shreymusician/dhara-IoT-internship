// Cohort Admin: the list of interns who were permanently deleted, and by whom.
import { useState } from 'react';
import { api, useApi } from '../api.js';
import { ROLE_LABELS } from '../roles.js';
import { ErrorText, Loading, dateTimeText, useAction } from './ui.jsx';

export default function DeletionHistory() {
  const { data, error, reload } = useApi('/interns/deletions');
  const [sure, setSure] = useState(false);
  const clear = useAction();
  if (!data) return <Loading error={error} />;

  return (
    <details className="card history">
      <summary>Deletion history ({data.deletions.length})</summary>
      <p className="muted small">Permanently deleted interns. Each entry is removed after one year.</p>
      {data.deletions.length === 0 ? (
        <p className="muted">Nobody has been deleted.</p>
      ) : (
        <table className="stack">
          <thead>
            <tr>
              <th>Intern</th>
              <th>Deleted by</th>
              <th>When</th>
            </tr>
          </thead>
          <tbody>
            {data.deletions.map((d) => (
              <tr key={d._id}>
                <td>{d.internName}</td>
                <td data-label="Deleted by">
                  {d.byName} ({ROLE_LABELS[d.byRole]})
                </td>
                <td data-label="When">{dateTimeText(d.deletedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {data.deletions.length > 0 && (
        <div className="row">
          {sure ? (
            <>
              <span className="muted small">Clear the whole list? This cannot be undone.</span>
              <button className="danger" disabled={clear.busy} onClick={() => clear.run(async () => { await api('/interns/deletions', { method: 'DELETE' }); setSure(false); reload(); })}>
                Yes, clear history
              </button>
              <button className="quiet" onClick={() => setSure(false)}>Keep it</button>
            </>
          ) : (
            <button className="danger" onClick={() => setSure(true)}>Clear deletion history</button>
          )}
          <ErrorText>{clear.error}</ErrorText>
        </div>
      )}
    </details>
  );
}
