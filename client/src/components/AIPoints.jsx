// Credit points: your own for interns and mentors, everyone's for the Cohort Admin.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, useApi } from '../api.js';
import Avatar from './Avatar.jsx';
import { ErrorText, Loading, useAction } from './ui.jsx';

const Breakdown = ({ parts }) => (
  <div className="table-wrap">
    <table>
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
            <td>{part.label}</td>
            <td>{part.count}</td>
            <td>{part.each}</td>
            <td>{part.points}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export function MyPoints() {
  const { data, error } = useApi('/insights/me');
  if (!data) return <Loading error={error} />;
  if (!data.me) return <p className="card muted">There are no points for this account yet.</p>;
  const { points } = data.me;
  return (
    <section className="card">
      <h2>My credit points</h2>
      <p className="points-total">{points.total}</p>
      <p className="muted small">
        Worked out by fixed rules from your activity in this app. Ask DHARA AI in the Chat tab how to improve.
      </p>
      <Breakdown parts={points.parts} />
    </section>
  );
}

function PeopleList({ title, people, isIntern }) {
  const ordered = [...people].sort((a, b) => b.points.total - a.points.total);
  return (
    <section className="card">
      <h2>{title}</h2>
      {ordered.length === 0 && <p className="muted">Nobody yet.</p>}
      {ordered.map((person) => (
        <details className="points-row" key={person.id}>
          <summary>
            <Avatar person={person} />
            <span className="points-name">{person.name}</span>
            <strong>{person.points.total} points</strong>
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
  const action = useAction();
  if (!data) return <Loading error={error} />;
  const of = (role) => data.people.filter((p) => p.role === role);

  return (
    <>
      <section className="card">
        <h2>AI summary</h2>
        <p className="muted">
          The AI reads the figures (with codes instead of names) and writes what is going well and who needs help. Check
          it against the numbers before acting on it.
        </p>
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
        {!ready && <p className="small muted">Connect your AI key in the Setup tab first.</p>}
        <ErrorText>{action.error}</ErrorText>
        {result && (
          <>
            <p className="pre ai-analysis">{result.analysis}</p>
            <small className="muted">
              {result.answeredBy.name} · {result.answeredBy.model}
            </small>
          </>
        )}
      </section>
      <PeopleList title="Interns" people={of('intern')} isIntern />
      <PeopleList title="Mentors" people={of('mentor')} />
      <p className="muted small">
        Points come from fixed rules. Days active show use of the app, not effort or hours worked.
      </p>
    </>
  );
}
