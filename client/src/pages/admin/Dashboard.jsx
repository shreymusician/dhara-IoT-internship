import { Link } from 'react-router-dom';
import { useApi } from '../../api.js';
import { Loading, ProgressBar, StatTile, StatusTiles, TopicProgress } from '../../components/ui.jsx';

export default function AdminDashboard() {
  const { data, error } = useApi('/dashboard', { live: true });
  if (!data) return <Loading error={error} />;
  const waiting = data.overall.submitted;

  return (
    <>
      <h1>Internship dashboard</h1>
      <StatusTiles counts={data.overall}>
        <StatTile label="Join requests" value={data.requestCount} to="/interns" />
        <StatTile label="Active interns" value={data.internCount} />
        <StatTile label="Assignments" value={data.assignmentCount} />
      </StatusTiles>
      {data.requestCount > 0 && (
        <p className="notice">
          {data.requestCount} join request{data.requestCount > 1 ? 's are' : ' is'} waiting.{' '}
          <Link to="/interns">Check requests</Link>
        </p>
      )}
      {waiting > 0 && (
        <p className="notice">
          {waiting} submission{waiting > 1 ? 's are' : ' is'} waiting for you.{' '}
          <Link to="/submissions">Review now</Link>
        </p>
      )}
      <section className="card">
        <h2>Intern progress</h2>
        {data.interns.length === 0 ? (
          <p className="muted">
            No interns yet. <Link to="/interns">Add your first intern</Link>.
          </p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Intern</th>
                  <th>Progress</th>
                  <th>To review</th>
                  <th>Needs changes</th>
                  <th>Overdue</th>
                </tr>
              </thead>
              <tbody>
                {data.interns.map((i) => (
                  <tr key={i.id}>
                    <td>
                      <Link to={`/interns/${i.id}`}>{i.name}</Link>
                    </td>
                    <td>
                      <ProgressBar counts={i.progress} />
                    </td>
                    <td>{i.progress.submitted}</td>
                    <td>{i.progress.needs_changes}</td>
                    <td>{i.progress.overdue}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <TopicProgress topics={data.topics} />
    </>
  );
}
