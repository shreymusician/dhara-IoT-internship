import { Link } from 'react-router-dom';
import { useApi } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { isCohortAdmin } from '../../roles.js';
import Avatar from '../../components/Avatar.jsx';
import { ActiveStatus } from '../../presence.jsx';
import { Loading, PageHead, ProgressBar, StatTile, TopicProgress } from '../../components/ui.jsx';

export default function AdminDashboard() {
  const cohortAdmin = isCohortAdmin(useAuth().user);
  const { data, error } = useApi('/dashboard');
  if (!data) return <Loading error={error} />;
  const waiting = data.overall.submitted;

  const { overall } = data;
  const nothingWaiting = data.requestCount + waiting + overall.overdue === 0;

  return (
    <>
      <PageHead
        title={cohortAdmin ? 'Cohort dashboard' : 'Internship dashboard'}
        text={nothingWaiting ? 'Nothing is waiting for you right now.' : 'Start with the items that need your attention.'}
      />
      <div className="overview">
        <section>
          <h2 className="group-title">Needs your attention</h2>
          <div className="tiles three">
            <StatTile label="Join requests" value={data.requestCount} to="/interns" alert />
            <StatTile label="Waiting for review" value={waiting} to="/submissions" alert />
            <StatTile label="Overdue" value={overall.overdue} alert={overall.overdue > 0} />
          </div>
        </section>
        <section>
          <h2 className="group-title">Your cohort</h2>
          <div className={cohortAdmin ? 'tiles three' : 'tiles two'}>
            {cohortAdmin && <StatTile label="Mentors" value={data.mentorCount} to="/mentors" />}
            <StatTile label="Active interns" value={data.internCount} to="/interns" />
            <StatTile label="Assignments" value={data.assignmentCount} to="/assignments" />
          </div>
        </section>
      </div>
      <section className="card">
        <h2>All assigned work</h2>
        <ProgressBar counts={overall} />
        <div className="tiles inside">
          <StatTile label="Approved" value={overall.approved} />
          <StatTile label="Waiting for review" value={overall.submitted} />
          <StatTile label="Needs changes" value={overall.needs_changes} />
          <StatTile label="Not started" value={overall.pending} />
          <StatTile label="Overdue" value={overall.overdue} />
        </div>
      </section>
      <section className="card">
        <h2>Intern progress</h2>
        {data.interns.length === 0 ? (
          <p className="muted">
            {cohortAdmin ? (
              <>
                No interns yet. <Link to="/interns">Add your first intern</Link>.
              </>
            ) : (
              'No interns have joined yet.'
            )}
          </p>
        ) : (
          <div className="table-wrap">
            <table className="stack">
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
                      <div className="name-cell">
                        <Avatar person={i} />
                        <span className="name-lines">
                          <Link to={`/interns/${i.id}`}>{i.name}</Link>
                          <ActiveStatus id={i.id} />
                        </span>
                      </div>
                    </td>
                    <td data-label="Progress">
                      <ProgressBar counts={i.progress} />
                    </td>
                    <td data-label="To review">{i.progress.submitted}</td>
                    <td data-label="Needs changes">{i.progress.needs_changes}</td>
                    <td data-label="Overdue">{i.progress.overdue}</td>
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
