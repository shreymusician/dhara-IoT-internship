import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, useApi } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import Avatar from '../../components/Avatar.jsx';
import JoinRequests from '../../components/JoinRequests.jsx';
import MentorSelect from '../../components/MentorSelect.jsx';
import { ErrorText, Loading, ProgressBar, TempPassword, formValues, useAction } from '../../components/ui.jsx';
import { isCohortAdmin } from '../../roles.js';

export default function Interns() {
  const cohortAdmin = isCohortAdmin(useAuth().user);
  const { data, error, reload } = useApi('/interns', { live: true });
  const [adding, setAdding] = useState(false);
  const [created, setCreated] = useState(null);
  const action = useAction();
  const [search, setSearch] = useState('');
  const [batch, setBatch] = useState('');

  function addIntern(event) {
    event.preventDefault();
    const body = formValues(event.currentTarget);
    action.run(async () => {
      const result = await api('/interns', { method: 'POST', body });
      setCreated({ email: result.intern.email, password: result.tempPassword });
      setAdding(false);
      reload();
    });
  }

  if (!data) return <Loading error={error} />;

  const batches = [...new Set(data.interns.map((i) => i.batch).filter(Boolean))].sort();
  const wanted = search.trim().toLowerCase();
  const shown = data.interns.filter(
    (i) =>
      (!batch || i.batch === batch) &&
      (!wanted || [i.name, i.email, i.college].some((value) => value.toLowerCase().includes(wanted))),
  );

  return (
    <>
      <div className="page-head">
        <h1>{cohortAdmin ? 'Interns' : 'My interns'}</h1>
        <div className="actions">
          {/* A normal link: the browser downloads the file using your login */}
          <a className="button ghost" href="/api/interns/export.csv" download>
            Download spreadsheet (CSV)
          </a>
          {cohortAdmin && !adding && <button onClick={() => setAdding(true)}>+ Add intern</button>}
        </div>
      </div>
      {cohortAdmin && <JoinRequests onApproved={reload} />}
      {created && <TempPassword info={created} onClose={() => setCreated(null)} />}
      {adding && (
        <form className="card form" onSubmit={addIntern}>
          <div className="row">
            <label>
              Full name
              <input name="name" maxLength={100} required />
            </label>
            <label>
              Email
              <input type="email" name="email" required />
            </label>
          </div>
          <div className="row">
            <label>
              Institution (optional)
              <input name="college" maxLength={120} />
            </label>
            <label>
              Batch (optional)
              <input name="batch" maxLength={120} />
            </label>
          </div>
          <MentorSelect label="Mentor (optional)" name="mentorId" defaultValue="" />
          <ErrorText>{action.error}</ErrorText>
          <div className="actions">
            <button disabled={action.busy}>{action.busy ? 'Adding…' : 'Add intern'}</button>
            <button type="button" className="ghost" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      <div className="filters">
        <label>
          Search by name, email or institution
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <label>
          Batch
          <select value={batch} onChange={(e) => setBatch(e.target.value)}>
            <option value="">All batches</option>
            {batches.map((b) => (
              <option key={b}>{b}</option>
            ))}
          </select>
        </label>
      </div>
      <section className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Institution</th>
              <th>Batch</th>
              {cohortAdmin && <th>Mentor</th>}
              <th>Progress</th>
              <th>Account</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((i) => (
              <tr key={i.id}>
                <td>
                  <div className="name-cell">
                    <Avatar person={i} />
                    <Link to={`/interns/${i.id}`}>{i.name}</Link>
                  </div>
                </td>
                <td>{i.email}</td>
                <td>{i.college || '-'}</td>
                <td>{i.batch || '-'}</td>
                {cohortAdmin && <td>{i.mentorName || 'Not assigned'}</td>}
                <td>
                  <ProgressBar counts={i.progress} />
                </td>
                <td>{i.active ? 'Active' : 'Deactivated'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && (
          <p className="muted">{data.interns.length === 0 ? 'No interns yet.' : 'No intern matches your search.'}</p>
        )}
      </section>
    </>
  );
}
