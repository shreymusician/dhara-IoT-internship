// Cohort Admin: the list of interns who were permanently deleted, and by whom.
import { useApi } from '../api.js';
import { ROLE_LABELS } from '../roles.js';
import { Loading, dateTimeText } from './ui.jsx';

export default function DeletionHistory() {
  const { data, error } = useApi('/interns/deletions');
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
    </details>
  );
}
