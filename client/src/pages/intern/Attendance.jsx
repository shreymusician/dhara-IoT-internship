import { useApi } from '../../api.js';
import { Loading, StatTile, dueText, PageHead } from '../../components/ui.jsx';

const LABELS = { present: 'Present', late: 'Late', absent: 'Absent' };
// Reuses the badge colours: green, yellow and red.
const COLOURS = { present: 'approved', late: 'needs_changes', absent: 'overdue' };

export default function Attendance() {
  const { data, error } = useApi('/attendance');
  if (!data) return <Loading error={error} />;
  const { summary, sessions } = data;

  return (
    <>
      <PageHead title="My attendance" text="Meetings you checked in to, or that your mentors marked for you." />
      {summary.marked === 0 ? (
        <p className="muted">No attendance has been recorded for you yet.</p>
      ) : (
        <>
          <div className="tiles four">
            <StatTile label="Attendance %" value={summary.percent} />
            <StatTile label="Present" value={summary.present} />
            <StatTile label="Late" value={summary.late} />
            <StatTile label="Absent" value={summary.absent} />
          </div>
          <section className="card table-wrap">
            <table className="stack">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Session</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s._id}>
                    <td>{dueText(s.date)}</td>
                    <td data-label="Session">{s.title}</td>
                    <td data-label="Status">
                      <span className={`badge ${COLOURS[s.status]}`}>{LABELS[s.status]}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </>
  );
}
