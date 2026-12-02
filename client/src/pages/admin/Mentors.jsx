// Cohort Admin only: invite and manage mentors. Mentors edit their own details.
import { api, useApi } from '../../api.js';
import Avatar from '../../components/Avatar.jsx';
import { ActiveStatus } from '../../presence.jsx';
import InviteLinks from '../../components/InviteLinks.jsx';
import ProfileDetails from '../../components/ProfileDetails.jsx';
import { ErrorText, Loading, useAction, PageHead } from '../../components/ui.jsx';

export default function Mentors() {
  const { data, error, reload } = useApi('/mentors');
  const action = useAction();

  if (!data) return <Loading error={error} />;

  function toggleActive(mentor) {
    if (mentor.active && !window.confirm(`Deactivate ${mentor.name}? They will lose access.`)) return;
    action.run(async () => {
      await api(`/mentors/${mentor.id}`, { method: 'PATCH', body: { active: !mentor.active } });
      reload();
    });
  }

  return (
    <>
      <PageHead title="Mentors" text="Your mentors are listed first. Invite a new one below the list." />
      <ErrorText>{action.error}</ErrorText>
      <section className="card">
        {data.mentors.length === 0 ? (
          <p className="muted">No mentors yet. Generate an invite link below and send it to the person.</p>
        ) : (
          <ul className="list">
            {data.mentors.map((m) => (
              <li key={m.id}>
                <div className="name-cell">
                  <Avatar person={m} />
                  <div>
                    <strong>
                      {m.name} {!m.active && <span className="badge overdue">Deactivated</span>}
                    </strong>
                    <span className="muted">{m.email}</span>
                    <ActiveStatus id={m.id} />
                  </div>
                </div>
                <span className="actions">
                  <button className="danger" onClick={() => toggleActive(m)} disabled={action.busy}>
                    {m.active ? 'Deactivate' : 'Reactivate'}
                  </button>
                </span>
                {m.profile && (
                  <details className="more">
                    <summary>See details</summary>
                    <ProfileDetails profile={m.profile} interestsLabel="Areas of expertise" />
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <InviteLinks />
    </>
  );
}
