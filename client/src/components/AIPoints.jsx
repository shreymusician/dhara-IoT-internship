// Credit points: your own for interns and mentors, everyone's for the Cohort Admin.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, useApi } from '../api.js';
import Avatar from './Avatar.jsx';
import Markdown from './Markdown.jsx';
import { ErrorText, Loading, useAction } from './ui.jsx';

// Each line of a breakdown gets a bar sized against the biggest line, so the
// biggest sources of points are easy to spot.
const Breakdown = ({ parts }) => {
  const top = Math.max(1, ...parts.map((p) => p.points));
  return (
    <div className="table-wrap">
      <table className="pts-table stack">
        <thead>
          <tr>
            <th>What counts</th>
            <th>How many</th>
            <th>Each</th>
            <th>Points</th>
          </tr>
        </thead>
        <tbody>
          {parts.map((part) => (
            <tr key={part.label}>
              <td data-label="What counts">{part.label}</td>
              <td data-label="How many">{part.count}</td>
              <td data-label="Each">{part.each}</td>
              <td data-label="Points" className="pts-cell">
                <span className="pts-bar" aria-hidden="true">
                  <i style={{ width: `${Math.round((part.points / top) * 100)}%` }} />
                </span>
                <strong>{part.points}</strong>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const Tile = ({ label, value, note }) => (
  <div className="ai-tile">
    <small>{label}</small>
    <strong>{value}</strong>
    {note && <span className="muted small">{note}</span>}
  </div>
);

export function MyPoints() {
  const { data, error } = useApi('/insights/me');
  if (!data) return <Loading error={error} />;
  if (!data.me) return <p className="card muted">There are no points for this account yet.</p>;
  const { points } = data.me;
  const best = [...points.parts].sort((a, b) => b.points - a.points)[0];
  return (
    <div className="ai-points-page">
      <section className="card ai-hero-card">
        <div>
          <h2>My credit points</h2>
          <p className="points-total">{points.total}</p>
          {best && best.points > 0 && (
            <p className="muted">
              Your biggest source so far: <strong>{best.label}</strong> ({best.points} points).
            </p>
          )}
        </div>
        <p className="muted small">
          Worked out by fixed rules from your activity in this app. Ask DHARA AI in the Chat tab how to improve.
        </p>
      </section>
      <section className="card">
        <h2>Where they come from</h2>
        <Breakdown parts={points.parts} />
      </section>
    </div>
  );
}

function PeopleList({ title, people, isIntern }) {
  const [query, setQuery] = useState('');
  const ordered = useMemo(() => [...people].sort((a, b) => b.points.total - a.points.total), [people]);
  const top = Math.max(1, ...ordered.map((p) => p.points.total));
  const shown = ordered
    .map((person, index) => ({ person, rank: index + 1 }))
    .filter(({ person }) => person.name.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <section className="card">
      <div className="ai-list-head">
        <h2>
          {title} <span className="count">{people.length}</span>
        </h2>
        {people.length > 5 && (
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${title.toLowerCase()}`}
            aria-label={`Search ${title.toLowerCase()}`}
          />
        )}
      </div>
      {ordered.length === 0 && <p className="muted">Nobody yet.</p>}
      {ordered.length > 0 && shown.length === 0 && <p className="muted">No one matches "{query}".</p>}
      {shown.map(({ person, rank }) => (
        <details className="points-row" key={person.id}>
          <summary>
            <span className={`ai-rank${rank <= 3 ? ' podium' : ''}`}>{rank}</span>
            <Avatar person={person} />
            <span className="points-name">{person.name}</span>
            <span className="ai-score" aria-hidden="true">
              <i style={{ width: `${Math.round((person.points.total / top) * 100)}%` }} />
            </span>
            <strong>{person.points.total} pts</strong>
          </summary>
          <Breakdown parts={person.points.parts} />
          {isIntern && (
            <p className="small">
              Attendance:{' '}
              {person.metrics.attendancePercent === null ? 'not marked yet' : `${person.metrics.attendancePercent}%`} ·{' '}
              <Link to={`/interns/${person.id}`}>Open profile</Link>
            </p>
          )}
        </details>
      ))}
    </section>
  );
}

export function Analytics({ ready }) {
  const { data, error } = useApi('/insights');
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);
  const action = useAction();
  if (!data) return <Loading error={error} />;
  const of = (role) => data.people.filter((p) => p.role === role);
  const interns = of('intern');
  const mentors = of('mentor');
  const total = data.people.reduce((sum, p) => sum + p.points.total, 0);
  const marked = interns.map((p) => p.metrics.attendancePercent).filter((v) => typeof v === 'number');
  const attendance = marked.length ? `${Math.round(marked.reduce((a, b) => a + b, 0) / marked.length)}%` : '–';
  const average = data.people.length ? Math.round(total / data.people.length) : 0;

  async function copy() {
    try {
      await navigator.clipboard.writeText(result.analysis);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* the browser refused; nothing to do */
    }
  }

  return (
    <div className="ai-points-page">
      <div className="ai-tiles">
        <Tile label="Interns" value={interns.length} />
        <Tile label="Mentors" value={mentors.length} />
        <Tile label="Points given" value={total} note={`about ${average} each`} />
        <Tile label="Average attendance" value={attendance} note={marked.length ? `${marked.length} interns marked` : 'nobody marked yet'} />
      </div>

      <section className="card">
        <div className="ai-list-head">
          <h2>AI summary</h2>
          <button
            onClick={() =>
              action.run(async () => {
                setResult(await api('/ai/analysis', { method: 'POST' }));
              })
            }
            disabled={action.busy || !ready}
          >
            {action.busy ? 'Analysing…' : result ? 'Analyse again' : 'Analyse the cohort'}
          </button>
        </div>
        <p className="muted small">
          The AI reads the figures (with codes instead of names) and writes what is going well and who needs help. Check
          it against the numbers before acting on it.
        </p>
        {!ready && (
          <p className="notice small">
            Connect your AI key in the <Link to="?tab=setup">Setup tab</Link> first.
          </p>
        )}
        <ErrorText>{action.error}</ErrorText>
        {action.busy && (
          <p className="ai-typing-line" role="status">
            <span className="ai-typing" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            Reading the figures…
          </p>
        )}
        {result && !action.busy && (
          <div className="ai-analysis">
            <Markdown text={result.analysis} />
            <div className="ai-foot-line">
              <small className="muted">
                {result.answeredBy ? `${result.answeredBy.name} · ${result.answeredBy.model}` : 'DHARA AI'}
              </small>
              <button type="button" className="quiet ai-small" onClick={copy}>
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
        )}
      </section>

      <PeopleList title="Interns" people={interns} isIntern />
      <PeopleList title="Mentors" people={mentors} />
      <p className="muted small">
        Points come from fixed rules. Days active show use of the app, not effort or hours worked.
      </p>
    </div>
  );
}
