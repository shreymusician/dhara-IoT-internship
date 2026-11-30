// People waiting to join. All staff see the list; only the Cohort Admin decides.
import { api, useApi } from '../api.js';
import Avatar from './Avatar.jsx';
import ProfileDetails from './ProfileDetails.jsx';
import { ErrorText, useAction } from './ui.jsx';

export default function JoinRequests({ onApproved, canDecide }) {
  const { data, error, reload } = useApi('/interns/requests', { live: true });
  const action = useAction();

  function approve(person) {
    action.run(async () => {
      await api(`/interns/requests/${person.id}/approve`, { method: 'POST' });
      reload();
      onApproved();
    });
  }

  function reject(person) {
    if (!window.confirm(`Reject ${person.name} (${person.email})? They will see that the application was not approved, and their details will be deleted.`)) return;
    action.run(async () => {
      await api(`/interns/requests/${person.id}/reject`, { method: 'POST' });
      reload();
    });
  }

  if (error) return <ErrorText>{error}</ErrorText>;
  if (!data || data.requests.length === 0) return null;

  return (
    <section className="card requests">
      <h2>Join requests ({data.requests.length})</h2>
      <p className="muted small">
        {canDecide
          ? 'Approve only people you recognise. Email addresses are not verified.'
          : 'The Cohort Admin approves or rejects these requests.'}
      </p>
      <ErrorText>{action.error}</ErrorText>
      <ul>
          {data.requests.map((person) => (
            <li key={person.id}>
              <div className="name-cell">
                <Avatar person={person} />
                <div className="who-text">
                  <strong>{person.name}</strong>
                  <span className="muted">{[person.email, person.college].filter(Boolean).join(' · ')}</span>
                </div>
              </div>
              {canDecide && (
                <div className="actions">
                  <button onClick={() => approve(person)} disabled={action.busy}>
                    Approve
                  </button>
                  <button className="danger" onClick={() => reject(person)} disabled={action.busy}>
                    Reject
                  </button>
                </div>
              )}
              <details>
                <summary>See sign-up details</summary>
                <ProfileDetails profile={person.profile} />
              </details>
            </li>
          ))}
      </ul>
    </section>
  );
}
