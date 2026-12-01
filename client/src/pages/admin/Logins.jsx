// When interns logged in and out. For the Cohort Admin and mentors.
import { useState } from 'react';
import { useApi } from '../../api.js';
import LoginTable from '../../components/LoginTable.jsx';
import { Loading, PageHead, StatTile } from '../../components/ui.jsx';

const today = (date) => new Date(date).toDateString() === new Date().toDateString();
const people = (records) => new Set(records.map((r) => r.intern.id)).size;

export default function Logins() {
  const [intern, setIntern] = useState('');
  const { data, error } = useApi(intern ? `/activity?intern=${intern}` : '/activity', { presence: true });
  // The list of names comes from the unfiltered answer, so it stays complete.
  const all = useApi('/activity', { presence: true });
  if (!all.data) return <Loading error={all.error} />;

  return (
    <>
      <PageHead title="Logins" text="When interns logged in and out. The newest is listed first." />
      <div className="tiles three">
        <StatTile label="Online now" value={people(all.data.records.filter((r) => r.state === 'online'))} />
        <StatTile label="Logged in today" value={people(all.data.records.filter((r) => today(r.loginAt)))} />
        <StatTile label="Interns" value={all.data.interns.length} />
      </div>
      <div className="filters">
        <label>
          Intern
          <select value={intern} onChange={(e) => setIntern(e.target.value)}>
            <option value="">All interns</option>
            {all.data.interns.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <section className="card">
        {data ? <LoginTable records={data.records} withNames={!intern} /> : <Loading error={error} />}
      </section>
      <p className="muted small">
        "Time in app" runs from login to logout, or to the last activity if the intern closed the app without logging
        out. It is not a measure of working time. The latest 200 logins are shown, and records are deleted after{' '}
        {all.data.keepDays} days.
      </p>
    </>
  );
}
