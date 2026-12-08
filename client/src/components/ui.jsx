// Small building blocks reused on many pages.
import { useState } from 'react';
import { Link } from 'react-router-dom';

const STATUS_LABELS = {
  pending: 'Not started',
  overdue: 'Overdue',
  submitted: 'Waiting for review',
  approved: 'Approved',
  needs_changes: 'Needs changes',
};

export const StatusBadge = ({ status }) => <span className={`badge ${status}`}>{STATUS_LABELS[status]}</span>;

export const ProgressBar = ({ counts }) => (
  <div className="progress" title={`${counts.approved} of ${counts.total} approved`}>
    <div className="track">
      <div className="fill" style={{ width: `${counts.percent}%` }} />
    </div>
    <span>
      {counts.approved}/{counts.total} approved ({counts.percent}%)
    </span>
  </div>
);

// With "to", the tile is also a link. With "alert", it turns amber when the number
// is above zero, or red with alert="urgent".
// The colour of a tile says what its number means.
const TONES = {
  Approved: 'green',
  'Waiting for review': 'sky',
  'Needs changes': 'amber',
  'Not started': 'slate',
  Overdue: 'coral',
  'Join requests': 'plum',
  Mentors: 'sky',
  'Active interns': 'green',
  Assignments: 'amber',
  Interns: 'plum',
  'Online now': 'green',
  'Logged in today': 'sky',
  'Attendance %': 'sky',
  Present: 'green',
  Late: 'amber',
  Absent: 'coral',
};

export function StatTile({ label, value, to, alert = false }) {
  const content = (
    <>
      <strong>{value}</strong>
      <span>{label}</span>
    </>
  );
  const tone = alert && value > 0 ? (alert === 'urgent' ? ' urgent' : ' attention') : '';
  const colour = TONES[label];
  if (!to) return <div className={`tile${tone}`} data-tone={colour}>{content}</div>;
  return (
    <Link to={to} className={`tile link${tone}`} data-tone={colour}>
      {content}
    </Link>
  );
}

// The title at the top of a page, with a short explanation and the main buttons.
export const PageHead = ({ title, text, children }) => (
  <div className="page-head">
    <div>
      <h1>{title}</h1>
      {text && <p className="muted">{text}</p>}
    </div>
    {children && <div className="actions">{children}</div>}
  </div>
);

export const StatusTiles = ({ counts, children }) => (
  <div className="tiles">
    {children}
    <StatTile label="Approved" value={counts.approved} />
    <StatTile label="Waiting for review" value={counts.submitted} />
    <StatTile label="Needs changes" value={counts.needs_changes} alert />
    <StatTile label="Not started" value={counts.pending} />
    <StatTile label="Overdue" value={counts.overdue} alert="urgent" />
  </div>
);

export const TopicProgress = ({ topics }) => (
  <section className="card">
    <h2>Progress by topic</h2>
    {topics.length === 0 && <p className="muted">No assignments yet.</p>}
    {topics.map((row) => (
      <div className="topic-row" key={row.topic}>
        <span>{row.topic}</span>
        <ProgressBar counts={row.counts} />
      </div>
    ))}
  </section>
);

// The one date style of the app: "2 Dec 2026", "4:17 pm" and both together.
const DAY = { day: 'numeric', month: 'short', year: 'numeric' };
const TIME = { hour: 'numeric', minute: '2-digit', hour12: true };
export const dateText = (value) => new Date(value).toLocaleDateString('en-IN', DAY);
export const timeText = (value) => new Date(value).toLocaleTimeString('en-IN', TIME);
export const dateTimeText = (value) => new Date(value).toLocaleString('en-IN', { ...DAY, ...TIME });

// Due dates are stored as "YYYY-MM-DD", with no time of day.
export const dueText = (dueDate) => {
  if (!dueDate) return 'No due date';
  const [y, m, d] = dueDate.split('-').map(Number);
  return dateText(new Date(y, m - 1, d));
};

export const ErrorText = ({ children }) =>
  children ? (
    <p className="error" role="alert">
      {children}
    </p>
  ) : null;

// Shows "Loading" or an error until data has arrived.
export const Loading = ({ error }) => (error ? <ErrorText>{error}</ErrorText> : <p className="loading">Loading…</p>);

// Handles the "saving..." and error states that every form needs.
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(task) {
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

// Reads every named input of a form into an object.
export const formValues = (form) => Object.fromEntries(new FormData(form));

export const TempPassword = ({ info, onClose }) => (
  <div className="notice" role="status">
    <p>
      Temporary password for <strong>{info.email}</strong>: <code>{info.password}</code>
    </p>
    <p className="muted">Copy it now and share it privately. It will not be shown again.</p>
    <button className="ghost" onClick={onClose}>
      Done
    </button>
  </div>
);
