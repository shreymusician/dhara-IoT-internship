import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, useApi } from '../../api.js';
import JoinRequests from '../../components/JoinRequests.jsx';
import { ErrorText, Loading, ProgressBar, TempPassword, formValues, useAction } from '../../components/ui.jsx';

export default function Interns() {
  const { data, error, reload } = useApi('/interns');
  const [adding, setAdding] = useState(false);
  const [created, setCreated] = useState(null);
  const action = useAction();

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

  return (
    <>
      <div className="page-head">
        <h1>Interns</h1>
        {!adding && <button onClick={() => setAdding(true)}>+ Add intern</button>}
      </div>
      <JoinRequests onApproved={reload} />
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
              College (optional)
              <input name="college" maxLength={120} />
            </label>
            <label>
              Batch (optional)
              <input name="batch" maxLength={120} />
            </label>
          </div>
          <ErrorText>{action.error}</ErrorText>
          <div className="actions">
            <button disabled={action.busy}>{action.busy ? 'Adding…' : 'Add intern'}</button>
            <button type="button" className="ghost" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      <section className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>College</th>
              <th>Batch</th>
              <th>Progress</th>
              <th>Account</th>
            </tr>
          </thead>
          <tbody>
            {data.interns.map((i) => (
              <tr key={i.id}>
                <td>
                  <Link to={`/interns/${i.id}`}>{i.name}</Link>
                </td>
                <td>{i.email}</td>
                <td>{i.college || '-'}</td>
                <td>{i.batch || '-'}</td>
                <td>
                  <ProgressBar counts={i.progress} />
                </td>
                <td>{i.active ? 'Active' : 'Deactivated'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data.interns.length === 0 && <p className="muted">No interns yet.</p>}
      </section>
    </>
  );
}
