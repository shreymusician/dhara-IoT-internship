import { Link, useSearchParams } from 'react-router-dom';
import { useApi } from '../../api.js';
import { Loading, StatusBadge } from '../../components/ui.jsx';

const TABS = [
  ['submitted', 'To review'],
  ['needs_changes', 'Needs changes'],
  ['approved', 'Approved'],
];

export default function Submissions() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? 'submitted';
  const { data, error } = useApi(`/submissions?status=${encodeURIComponent(status)}`, { live: true });

  return (
    <>
      <h1>Reviews</h1>
      <div className="tabs">
        {TABS.map(([value, label]) => (
          <button key={value} className={value === status ? '' : 'ghost'} onClick={() => setParams({ status: value })}>
            {label}
          </button>
        ))}
      </div>
      {!data ? (
        <Loading error={error} />
      ) : (
        <section className="card table-wrap">
          {data.submissions.length === 0 ? (
            <p className="muted">Nothing here right now.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Intern</th>
                  <th>Assignment</th>
                  <th>Submitted</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.submissions.map((s) => (
                  <tr key={s._id}>
                    <td>{s.intern?.name}</td>
                    <td>{s.assignment?.title}</td>
                    <td>{new Date(s.submittedAt).toLocaleString('en-IN')}</td>
                    <td>
                      <StatusBadge status={s.status} />
                    </td>
                    <td>
                      <Link to={`/submissions/${s._id}`}>Open</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </>
  );
}
