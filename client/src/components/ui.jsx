// Small building blocks reused on many pages.
import { animate, motion, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';

const STATUS_LABELS = {
  pending: 'Not started',
  overdue: 'Overdue',
  submitted: 'Waiting for review',
  approved: 'Approved',
  needs_changes: 'Needs changes',
};

export const StatusBadge = ({ status }) => <span className={`badge ${status}`}>{STATUS_LABELS[status]}</span>;

// The bar fills up from empty when it appears.
export function ProgressBar({ counts }) {
  const reduce = useReducedMotion();
  return (
    <div className="progress" title={`${counts.approved} of ${counts.total} approved`}>
      <div className="track">
        <motion.div
          className="fill"
          initial={{ width: reduce ? `${counts.percent}%` : 0 }}
          animate={{ width: `${counts.percent}%` }}
          transition={{ duration: reduce ? 0 : 0.9, ease: 'easeOut' }}
        />
      </div>
      <span>
        {counts.approved}/{counts.total} approved ({counts.percent}%)
      </span>
    </div>
  );
}

// A number that counts up to its value.
function CountUp({ value }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (reduce) return undefined;
    const controls = animate(0, value, { duration: 0.8, onUpdate: (v) => setShown(Math.round(v)) });
    return () => controls.stop();
  }, [value, reduce]);
  return reduce ? value : shown;
}

export const StatTile = ({ label, value }) => (
  <div className="tile">
    <strong>
      <CountUp value={value} />
    </strong>
    <span>{label}</span>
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
