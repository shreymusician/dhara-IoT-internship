import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, useApi } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import MentorSelect from '../../components/MentorSelect.jsx';
import { isCohortAdmin } from '../../roles.js';
import Avatar from '../../components/Avatar.jsx';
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

export default function InternDetail() {
  const { id } = useParams();
  const cohortAdmin = isCohortAdmin(useAuth().user);
  const { data, error, reload } = useApi(`/interns/${id}`);
  const [temp, setTemp] = useState(null);
  const [saved, setSaved] = useState(false);
  const action = useAction();

  if (!data) return <Loading error={error} />;
  const { intern, progress, work, attendance } = data;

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
      await update({ active: !intern.active });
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
      <Link to="/interns">← All interns</Link>
      <h1 className="name-cell">
        <Avatar person={intern} large />
        {intern.name} {!intern.active && <span className="badge overdue">Deactivated</span>}
      </h1>
      <p>
        <strong>Mentor:</strong> {intern.mentorName || 'Not assigned yet'}
      </p>
      <section className="card">
        <h2>Sign-up details</h2>
        <ProfileDetails profile={intern.profile} />
      </section>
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
          <table>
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
                  <td>{w.topic}</td>
                  <td>{dueText(w.dueDate)}</td>
                  <td>
                    <StatusBadge status={w.status} />
                  </td>
                  <td>{w.submissionId && <Link to={`/submissions/${w.submissionId}`}>Open work</Link>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {work.length === 0 && <p className="muted">Nothing assigned yet.</p>}
      </section>

      {temp && <TempPassword info={temp} onClose={() => setTemp(null)} />}
      {/* Only the Cohort Admin changes an intern's details and mentor */}
      {cohortAdmin && (
      <form className="card form" onSubmit={save} key={id}>
        <h2>Details</h2>
        <MentorSelect name="mentorId" defaultValue={intern.mentorId ?? ''} current={intern.mentorId} />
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
          <button type="button" className="danger" onClick={toggleActive} disabled={action.busy}>
            {intern.active ? 'Deactivate' : 'Reactivate'}
          </button>
        </div>
      </form>
      )}
    </>
  );
}
