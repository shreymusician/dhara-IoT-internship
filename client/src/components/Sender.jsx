// "Sent by" line: the picture, name and role of the mentor or Cohort Admin behind something,
// so nothing reaches an intern anonymously. Not clickable, so it also sits inside cards that are links.
import Avatar from './Avatar.jsx';
import './sender.css';

const ROLE = { admin: 'Cohort Admin', mentor: 'Mentor' };

export default function Sender({ person, prefix = 'Sent by', when }) {
  if (!person) {
    return (
      <span className="sender muted small">
        {prefix} a former team member{when ? ` · ${when}` : ''}
      </span>
    );
  }
  return (
    <span className="sender">
      <Avatar person={person} own />
      <span className="sender-text">
        <span className="muted">{prefix}</span> <strong>{person.name}</strong>{' '}
        <span className={`sender-role role-${person.role}`}>{ROLE[person.role] ?? person.role}</span>
        {when && <span className="muted"> · {when}</span>}
      </span>
    </span>
  );
}
