// Login and logout times, used on the Logins page and on an intern's page.
import { Link } from 'react-router-dom';
import Avatar from './Avatar.jsx';

const when = (date) => new Date(date).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

function duration(from, to) {
  const minutes = Math.max(0, Math.round((new Date(to) - new Date(from)) / 60000));
  if (minutes < 1) return 'Under a minute';
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
}

const STATES = {
  online: ['approved', 'Online now'],
  logged_out: ['pending', 'Logged out'],
  away: ['needs_changes', 'Not logged out'],
  expired: ['pending', 'Login expired'],
};
const ENDED = {
  password: 'password changed',
  password_reset: 'password reset by staff',
  deactivated: 'account deactivated',
};

// "withNames" adds a column saying whose login it is.
export default function LoginTable({ records, withNames = false }) {
  if (records.length === 0) return <p className="muted">No logins recorded yet.</p>;
  return (
    <div className="table-wrap">
      <table className="stack">
        <thead>
          <tr>
            {withNames && <th>Intern</th>}
            <th>Logged in</th>
            <th>Logged out</th>
            <th>Last active</th>
            <th>Time in app</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {records.map((r) => {
            const [colour, label] = STATES[r.state];
            return (
              <tr key={r.id}>
                {withNames && (
                  <td>
                    <div className="name-cell">
                      <Avatar person={r.intern} />
                      <Link to={`/interns/${r.intern.id}`}>{r.intern.name}</Link>
                    </div>
                  </td>
                )}
                <td data-label="Logged in">{when(r.loginAt)}</td>
                <td data-label="Logged out">
                  {r.logoutAt ? when(r.logoutAt) : '-'}
                  {ENDED[r.endedBy] && <div className="muted small">{ENDED[r.endedBy]}</div>}
                </td>
                <td data-label="Last active">{r.state === 'online' ? 'Now' : when(r.lastSeenAt)}</td>
                <td data-label="Time in app">{duration(r.loginAt, r.logoutAt ?? r.lastSeenAt)}</td>
                <td data-label="Status">
                  <span className={`badge ${colour}`}>{label}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
