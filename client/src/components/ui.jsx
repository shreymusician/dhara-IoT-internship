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

// With "to", the tile is also a link. With "alert", it stands out when something is waiting.
export function StatTile({ label, value, to, alert = false }) {
  const content = (
    <>
      <strong>{value}</strong>
      <span>{label}</span>
    </>
  );
  if (!to) return <div className="tile">{content}</div>;
  return (
    <Link to={to} className={alert && value > 0 ? 'tile link attention' : 'tile link'}>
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
    <StatTile label="Needs changes" value={counts.needs_changes} />
    <StatTile label="Not started" value={counts.pending} />
    <StatTile label="Overdue" value={counts.overdue} />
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

export const dueText = (dueDate) => {
  if (!dueDate) return 'No due date';
  const [y, m, d] = dueDate.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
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
