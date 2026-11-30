import { Link } from 'react-router-dom';
import { useApi } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import AnnouncementList from '../../components/AnnouncementList.jsx';
import { Loading, ProgressBar, StatusBadge, StatusTiles, TopicProgress, dueText } from '../../components/ui.jsx';

// Work that needs the intern's attention comes first.
const ORDER = { overdue: 0, needs_changes: 1, pending: 2, submitted: 3, approved: 4 };

export default function InternDashboard() {
  const { user } = useAuth();
  const dashboard = useApi('/dashboard', { live: true });
  const list = useApi('/assignments', { live: true });
  // Optional: the page still works if this one fails to load.
  const news = useApi('/announcements', { live: true }).data?.announcements ?? [];
  if (!dashboard.data || !list.data) return <Loading error={dashboard.error || list.error} />;

  const assignments = list.data.assignments.toSorted((a, b) => ORDER[a.status] - ORDER[b.status]);

  return (
    <>
      <h1>Hello, {user.name}</h1>
      <p className="muted">
        {dashboard.data.mentor
          ? `Your mentor: ${dashboard.data.mentor.name} (${dashboard.data.mentor.email})`
          : 'A mentor has not been assigned to you yet.'}
      </p>
      {news.length > 0 && (
        <>
          <AnnouncementList items={news.slice(0, 2)} />
          {news.length > 2 && (
            <p>
              <Link to="/announcements">See all announcements</Link>
            </p>
          )}
        </>
      )}
      <section className="card">
        <h2>Your progress</h2>
        <ProgressBar counts={dashboard.data.overall} />
      </section>
      <StatusTiles counts={dashboard.data.overall} />
      <h2>Your assignments</h2>
      {assignments.length === 0 && <p className="muted">Nothing assigned yet. Check back soon.</p>}
      <div className="grid">
        {assignments.map((a) => (
          <Link to={`/assignments/${a.id}`} className="card item" key={a.id}>
            <span className="topic">{a.topic}</span>
            <h2>{a.title}</h2>
            <span className="muted">{dueText(a.dueDate)}</span>
            <StatusBadge status={a.status} />
          </Link>
        ))}
      </div>
      <TopicProgress topics={dashboard.data.topics} />
    </>
  );
}
