import { Link, useSearchParams } from 'react-router-dom';
import { useApi } from '../../api.js';
import Avatar from '../../components/Avatar.jsx';
import { Loading, StatusBadge, PageHead, dateTimeText } from '../../components/ui.jsx';

const TABS = [
  ['submitted', 'To review'],
  ['needs_changes', 'Needs changes'],
  ['approved', 'Approved'],
];

export default function Submissions() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? 'submitted';
  const { data, error } = useApi(`/submissions?status=${encodeURIComponent(status)}`);

  return (
    <>
      <PageHead title="Reviews" text="Work waiting the longest is listed first." />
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
            <table className="stack">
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
                    <td>
                      {s.intern && (
                        <div className="name-cell">
                          <Avatar person={{ ...s.intern, id: s.intern._id }} />
                          <Link to={`/interns/${s.intern._id}`}>{s.intern.name}</Link>
                        </div>
                      )}
                    </td>
                    <td data-label="Assignment">{s.assignment?.title}</td>
                    <td data-label="Submitted">{dateTimeText(s.submittedAt)}</td>
                    <td data-label="Status">
                      <StatusBadge status={s.status} />
                    </td>
                    <td data-label="">
                      <Link to={`/submissions/${s._id}`} className="button btn-review">
                        {status === 'submitted' ? 'Review' : 'Open'}
                      </Link>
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
