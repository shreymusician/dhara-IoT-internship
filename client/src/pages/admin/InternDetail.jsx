import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, useApi } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { isCohortAdmin } from '../../roles.js';
import Avatar from '../../components/Avatar.jsx';
import DeleteIntern from '../../components/DeleteIntern.jsx';
import { ActiveStatus } from '../../presence.jsx';
import LoginTable from '../../components/LoginTable.jsx';
import ProfileDetails from '../../components/ProfileDetails.jsx';
import {
  ErrorText,
  Loading,
  ProgressBar,
  StatusBadge,
  TempPassword,
  dueText,
  formValues,
  useAction,
} from '../../components/ui.jsx';

function RecentLogins({ id }) {
  const { data, error } = useApi(`/activity?intern=${id}`, { presence: true });
  return (
    <section className="card">
      <h2>Recent logins</h2>
      {data ? <LoginTable records={data.records.slice(0, 10)} /> : <Loading error={error} />}
    </section>
  );
}

export default function InternDetail() {
  const { id } = useParams();
  const cohortAdmin = isCohortAdmin(useAuth().user);
  const { data, error, reload } = useApi(`/interns/${id}`);
  const [temp, setTemp] = useState(null);
  const [saved, setSaved] = useState(false);
  const action = useAction();

  if (!data) return <Loading error={error} />;
  const { intern, progress, work, attendance, quizAttempts } = data;

  const update = (body) => api(`/interns/${id}`, { method: 'PATCH', body });

  function save(event) {
    event.preventDefault();
    const body = formValues(event.currentTarget);
    setSaved(false);
    action.run(async () => {
      await update(body);
      setSaved(true);
      reload();
    });
  }

  function toggleActive() {
    if (intern.active && !window.confirm(`Deactivate ${intern.name}? They will not be able to log in.`)) return;
    action.run(async () => {
      await api(`/interns/${id}/active`, { method: 'PATCH', body: { active: !intern.active } });
      reload();
    });
  }

  function resetPassword() {
    if (!window.confirm(`Reset the password for ${intern.name}?`)) return;
    action.run(async () => {
      const result = await api(`/interns/${id}/reset-password`, { method: 'POST' });
      setTemp({ email: intern.email, password: result.tempPassword });
    });
  }

  return (
    <>
      <Link to="/interns" className="back">← All interns</Link>
      <h1 className="name-cell">
        <Avatar person={intern} large />
        {intern.name} {!intern.active && <span className="badge overdue">Deactivated</span>}
      </h1>
      <p className="under-title">
        <ActiveStatus id={intern.id} />
      </p>
      <section className="card">
        <h2>Progress</h2>
        <ProgressBar counts={progress} />
        <p>
          <strong>Attendance:</strong>{' '}
          {attendance.marked === 0
            ? 'not recorded yet'
            : `${attendance.percent}% (${attendance.present} present, ${attendance.late} late, ${attendance.absent} absent)`}
        </p>
        <div className="table-wrap">
          <table className="stack">
            <thead>
              <tr>
                <th>Assignment</th>
                <th>Topic</th>
                <th>Due</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {work.map((w) => (
                <tr key={w.assignmentId}>
                  <td>
                    <Link to={`/assignments/${w.assignmentId}`}>{w.title}</Link>
                  </td>
                  <td data-label="Topic">{w.topic}</td>
                  <td data-label="Due">{dueText(w.dueDate)}</td>
                  <td data-label="Status">
                    <StatusBadge status={w.status} />
                  </td>
                  <td data-label="">{w.submissionId && <Link to={`/submissions/${w.submissionId}`}>Open work</Link>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {work.length === 0 && <p className="muted">Nothing assigned yet.</p>}
      </section>

      <section className="card">
        <h2>Sign-up details</h2>
        <ProfileDetails profile={intern.profile} />
        {quizAttempts > 0 && (
          <p>
            <Link to={`/quiz/results/${intern.id}`}>See Dhara Quiz results</Link>
          </p>
        )}
      </section>
      <RecentLogins id={id} />

      {temp && <TempPassword info={temp} onClose={() => setTemp(null)} />}
      {/* Only the Cohort Admin changes an intern's details */}
      {cohortAdmin && (
      <form className="card form" onSubmit={save} key={id}>
        <h2>Details</h2>
        <div className="row">
          <label>
            Full name
            <input name="name" defaultValue={intern.name} maxLength={100} required />
          </label>
          <label>
            Email
            <input type="email" name="email" defaultValue={intern.email} required />
          </label>
        </div>
        <div className="row">
          <label>
            Institution
            <input name="college" defaultValue={intern.college} maxLength={120} />
          </label>
          <label>
            Batch
            <input name="batch" defaultValue={intern.batch} maxLength={120} />
          </label>
        </div>
        <ErrorText>{action.error}</ErrorText>
        {saved && <p className="success">Saved.</p>}
        <div className="actions">
          <button disabled={action.busy}>Save changes</button>
          <button type="button" className="ghost" onClick={resetPassword} disabled={action.busy}>
            Reset password
          </button>
        </div>
      </form>
      )}

      {/* The Cohort Admin and mentors can both do this */}
      <section className="card">
        <h2>Account access</h2>
        <p className="muted">
          {intern.active
            ? 'Deactivating is temporary: it logs them out and closes the internship pages to them. Their work and attendance are kept.'
            : 'This account is deactivated. Reactivate it to let them use the internship pages again.'}
        </p>
        <ErrorText>{action.error}</ErrorText>
        <div className="actions">
          <button type="button" className={intern.active ? 'danger' : ''} onClick={toggleActive} disabled={action.busy}>
            {intern.active ? 'Deactivate intern' : 'Reactivate intern'}
          </button>
        </div>
      </section>
      <DeleteIntern intern={intern} key={intern.id} />
    </>
  );
}
