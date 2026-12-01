import { Link } from 'react-router-dom';
import { useApi } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import AnnouncementList from '../../components/AnnouncementList.jsx';
import { Loading, ProgressBar, StatusBadge, StatusTiles, TopicProgress, dueText, PageHead } from '../../components/ui.jsx';

// Work that needs the intern's attention comes first.
const ORDER = { overdue: 0, needs_changes: 1, pending: 2, submitted: 3, approved: 4 };

export default function InternDashboard() {
  const { user } = useAuth();
  const dashboard = useApi('/dashboard');
  const list = useApi('/assignments');
  // Optional: the page still works if this one fails to load.
  const news = useApi('/announcements').data?.announcements ?? [];
  if (!dashboard.data || !list.data) return <Loading error={dashboard.error || list.error} />;

  const assignments = list.data.assignments.toSorted((a, b) => ORDER[a.status] - ORDER[b.status]);

  const toDo = assignments.filter((a) => ['overdue', 'needs_changes', 'pending'].includes(a.status)).length;

  return (
    <>
      <PageHead
        title={`Hello, ${user.name}`}
        text={
          toDo > 0
            ? `You have ${toDo} ${toDo === 1 ? 'assignment' : 'assignments'} to work on.`
            : 'You have nothing to hand in right now.'
        }
      />
      <section className="card">
        <h2>Your progress</h2>
        <ProgressBar counts={dashboard.data.overall} />
        <div className="inside">
          <StatusTiles counts={dashboard.data.overall} />
        </div>
      </section>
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
      {news.length > 0 && (
        <>
          <div className="section-head">
            <h2>Latest announcements</h2>
            <Link to="/announcements">See all</Link>
          </div>
          <AnnouncementList items={news.slice(0, 2)} />
        </>
      )}
      <TopicProgress topics={dashboard.data.topics} />
    </>
  );
}
