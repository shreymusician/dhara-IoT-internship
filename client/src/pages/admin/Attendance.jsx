// Meetings and attendance. Staff schedule a meeting with its link; when it is over they make
// a check-in link that works for five minutes and paste it into the meeting chat. Interns who
// open it and confirm who they are (and rate the meeting) are marked present by themselves,
// and whoever is left when it expires is marked absent. Marks can still be fixed by hand.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, Copy, ExternalLink, ListChecks, MessageSquareText, Pencil, Send, Trash2 } from 'lucide-react';
import { api, useApi } from '../../api.js';
import './../../components/stars.css';
import { Stars } from '../../components/Stars.jsx';
import Avatar from '../../components/Avatar.jsx';
import './attendance.css';
import { ErrorText, Loading, dateTimeText, dueText, formValues, useAction, PageHead } from '../../components/ui.jsx';

const CHOICES = [
  ['present', 'Present'],
  ['late', 'Late'],
  ['absent', 'Absent'],
];

// Today in the browser's own time zone, as "YYYY-MM-DD".
const todayText = () => new Date().toLocaleDateString('en-CA');
const clock = (time) => {
  if (!time) return '';
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};

function MeetingForm({ meeting, onDone, onCancel }) {
  const action = useAction();

  function submit(event) {
    event.preventDefault();
    const body = formValues(event.currentTarget);
    action.run(async () => {
      await api(meeting ? `/attendance/${meeting._id}` : '/attendance', { method: meeting ? 'PUT' : 'POST', body });
      onDone();
    });
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h2>{meeting ? 'Edit meeting' : 'Schedule a meeting'}</h2>
      <label>
        Meeting name
        <input name="title" defaultValue={meeting?.title} maxLength={150} required placeholder="e.g. Weekly sync" />
      </label>
      <div className="row">
        <label>
          Date
          <input type="date" name="date" defaultValue={meeting?.date ?? todayText()} required />
        </label>
        <label>
          <span>
            Time <span className="optional">(optional)</span>
          </span>
          <input type="time" name="time" defaultValue={meeting?.time} />
        </label>
      </div>
      <label>
        <span>
          Meeting link <span className="optional">(optional)</span>
        </span>
        <input type="url" name="link" defaultValue={meeting?.link} maxLength={500} placeholder="https://meet.google.com/…" />
      </label>
      <label>
        <span>
          Note <span className="optional">(optional)</span>
        </span>
        <textarea name="note" rows={2} defaultValue={meeting?.note} maxLength={500} />
      </label>
      <p className="muted small">Everyone is notified, and the meeting shows on their Agenda & Meetings page with a Join link.</p>
      <ErrorText>{action.error}</ErrorText>
      <div className="actions">
        <button className="btn-save" disabled={action.busy}>
          {action.busy ? 'Saving…' : 'Save meeting'}
        </button>
        <button type="button" className="ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

// Fixing marks by hand, for example for someone who could not check in.
function MarksForm({ meeting, interns, onDone, onCancel }) {
  const marked = Object.fromEntries(meeting.records.map((r) => [r.intern, r.status]));
  const people = interns.filter((i) => i.active || marked[i.id]);
  const [records, setRecords] = useState(marked);
  const action = useAction();

  function submit(event) {
    event.preventDefault();
    action.run(async () => {
      const { _id, title, date, time, link, note } = meeting;
      await api(`/attendance/${_id}`, { method: 'PUT', body: { title, date, time, link, note, records } });
      onDone();
    });
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h2>Marks for {meeting.title}</h2>
      <p className="muted small">People who have not been marked stay unmarked. Choosing a mark here replaces the one from the link.</p>
      {people.length === 0 && <p className="muted">Add an intern first.</p>}
      {people.map((i) => (
        <fieldset key={i.id}>
          <legend>{i.name}</legend>
          {CHOICES.map(([value, label]) => (
            <label className="check" key={value}>
              <input type="radio" name={`mark-${i.id}`} checked={records[i.id] === value} onChange={() => setRecords((r) => ({ ...r, [i.id]: value }))} />
              {label}
            </label>
          ))}
        </fieldset>
      ))}
      <ErrorText>{action.error}</ErrorText>
      <div className="actions">
        <button className="btn-save" disabled={action.busy || people.length === 0}>
          Save marks
        </button>
        <button type="button" className="ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

// Minutes:seconds left until a moment.
function Countdown({ until, onEnd }) {
  const [left, setLeft] = useState(() => Math.max(0, new Date(until) - Date.now()));
  useEffect(() => {
    const tick = () => {
      const rest = Math.max(0, new Date(until) - Date.now());
      setLeft(rest);
      if (rest === 0) onEnd?.();
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [until, onEnd]);
  const total = Math.ceil(left / 1000);
  return <strong>{`${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`}</strong>;
}

// The link to paste into the meeting chat. It is shown once: only a fingerprint is stored.
function LinkPanel({ meeting, made, onNew, onClose, busy }) {
  const url = `${window.location.origin}${made.path}`;
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      document.getElementById('checkin-url')?.select(); // the person can press Ctrl+C
    }
  }

  return (
    <section className="card checkin-panel" aria-label={`Check-in link for ${meeting.title}`}>
      <h2>Check-in link for {meeting.title}</h2>
      <p>
        Paste this in the meeting chat once the meeting is over. It works for <Countdown until={made.expiresAt} /> more minutes.
        Interns open it, enter their email and password, rate the meeting, and are marked present. When it expires, everyone who did not check in is marked absent.
      </p>
      <div className="checkin-url">
        <input id="checkin-url" readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Check-in link" />
        <button type="button" className="btn-send" onClick={copy}>
          {copied ? <Check size={16} className="ico" aria-hidden="true" /> : <Copy size={16} className="ico" aria-hidden="true" />} {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <div className="actions">
        <button type="button" className="ghost" onClick={onNew} disabled={busy}>
          Make a new link
        </button>
        <button type="button" className="ghost" onClick={onClose}>
          Hide
        </button>
      </div>
    </section>
  );
}

function FeedbackPanel({ meeting, onClose }) {
  const { data, error } = useApi(`/attendance/${meeting._id}/feedback`);
  return (
    <section className="card" aria-label={`Feedback for ${meeting.title}`}>
      <h2>Feedback for {meeting.title}</h2>
      {!data ? (
        <Loading error={error} />
      ) : data.feedback.length === 0 ? (
        <p className="muted">No ratings yet. They arrive when interns check in through the link.</p>
      ) : (
        <ul className="feedback-list">
          {data.feedback.map((f, i) => (
            <li key={i}>
              <div>
                <strong>{f.name}</strong> <Stars value={f.rating} />
              </div>
              {f.feedback && <p>{f.feedback}</p>}
            </li>
          ))}
        </ul>
      )}
      <div className="actions">
        <button type="button" className="ghost" onClick={onClose}>
          Close
        </button>
      </div>
    </section>
  );
}

// One meeting. The three tiles open to show who is behind each number.
function MeetingCard({ meeting: m, people, busy, onLink, onOpen, onRemove }) {
  const [open, setOpen] = useState(''); // which tile is showing its names
  const groups = CHOICES.map(([status, label]) => {
    const list = m.records
      .filter((r) => r.status === status)
      .map((r) => people.get(r.intern) ?? { id: r.intern, name: 'Former intern', gone: true })
      .sort((a, b) => a.name.localeCompare(b.name));
    return { status, label, list };
  });
  const marked = m.records.length;
  const shown = groups.find((g) => g.status === open);
  const day = new Date(`${m.date}T00:00:00`);

  return (
    <li className="mt">
      <div className="mt-top">
        <time className="mt-date" dateTime={m.date} aria-label={dueText(m.date)}>
          <b>{day.getDate()}</b>
          <span>{day.toLocaleDateString('en-GB', { month: 'short', year: '2-digit' })}</span>
        </time>
        <div className="mt-head">
          <h2>{m.title}</h2>
          <div className="mt-facts">
            <span>
              {day.toLocaleDateString('en-GB', { weekday: 'long' })}
              {m.time && ` · ${clock(m.time)}`}
            </span>
            {m.link && (
              <a href={m.link} target="_blank" rel="noreferrer">
                <ExternalLink size={13} aria-hidden="true" /> Meeting link
              </a>
            )}
            {m.linkOpen && <span className="mt-live">Check-in open until {dateTimeText(m.linkExpiresAt)}</span>}
          </div>
        </div>
      </div>

      <div className="mt-strip" aria-hidden="true">
        {groups.map((g) => g.list.length > 0 && <i key={g.status} data-tone={g.status} style={{ width: `${(g.list.length / marked) * 100}%` }} />)}
      </div>
      <div className="mt-tiles">
        {groups.map((g) => (
          <button key={g.status} type="button" className="quiet mt-tile" data-tone={g.status} aria-expanded={open === g.status} onClick={() => setOpen(open === g.status ? '' : g.status)}>
            <b>{g.list.length}</b>
            <span>{g.label}</span>
            <ChevronDown size={18} aria-hidden="true" />
          </button>
        ))}
      </div>
      {shown && (
        <div className="mt-people" data-tone={shown.status}>
          {shown.list.length === 0 ? (
            <p className="muted small">Nobody is marked {shown.label.toLowerCase()}.</p>
          ) : (
            <ul>
              {shown.list.map((p) => (
                <li key={p.id}>
                  {p.gone ? (
                    <span>{p.name}</span>
                  ) : (
                    <Link to={`/interns/${p.id}`}>
                      <Avatar person={p} />
                      {p.name}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="mt-rating">
        {m.averageRating ? (
          <>
            <Stars value={m.averageRating} size={15} /> {m.averageRating} from {m.ratings} {m.ratings === 1 ? 'rating' : 'ratings'}
          </>
        ) : (
          'No ratings yet'
        )}
      </div>

      <div className="mt-foot">
        <button type="button" className="quiet mt-go" onClick={() => onLink(m)} disabled={busy}>
          <Send size={17} aria-hidden="true" /> Check-in link
        </button>
        <div className="mt-bar">
          <button type="button" className="quiet mt-tool" onClick={() => onOpen('feedback', m)}>
            <MessageSquareText size={17} aria-hidden="true" /> Feedback
          </button>
          <button type="button" className="quiet mt-tool" onClick={() => onOpen('marks', m)}>
            <ListChecks size={17} aria-hidden="true" /> Marks
          </button>
          <button type="button" className="quiet mt-tool" onClick={() => onOpen('edit', m)}>
            <Pencil size={17} aria-hidden="true" /> Edit
          </button>
          <button type="button" className="quiet mt-tool danger-tool" onClick={() => onRemove(m)} disabled={busy}>
            <Trash2 size={17} aria-hidden="true" /> Delete
          </button>
        </div>
      </div>
    </li>
  );
}

export default function Attendance() {
  const meetings = useApi('/attendance');
  const interns = useApi('/interns');
  // what is open: { type: 'new' | 'edit' | 'marks' | 'feedback' | 'link', meeting, made }
  const [panel, setPanel] = useState(null);
  const action = useAction();

  if (!meetings.data || !interns.data) return <Loading error={meetings.error || interns.error} />;

  const done = () => {
    setPanel(null);
    meetings.reload();
  };

  function remove(meeting) {
    if (!window.confirm(`Delete "${meeting.title}" and its attendance marks?`)) return;
    action.run(async () => {
      await api(`/attendance/${meeting._id}`, { method: 'DELETE' });
      done();
    });
  }

  function makeLink(meeting) {
    action.run(async () => {
      const made = await api(`/attendance/${meeting._id}/checkin-link`, { method: 'POST' });
      setPanel({ type: 'link', meeting, made });
      meetings.reload();
    });
  }

  const people = new Map(interns.data.interns.map((i) => [i.id, i]));
  // The form or panel appears at the top of the page, so bring it into view.
  const openPanel = (type, meeting) => {
    setPanel({ type, meeting });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <>
      <PageHead title="Attendance" text="Schedule meetings, then share a 5-minute check-in link in the meeting chat when one ends.">
        {!panel && (
          <button className="btn-add" onClick={() => setPanel({ type: 'new' })}>
            New meeting
          </button>
        )}
      </PageHead>

      {panel?.type === 'new' && <MeetingForm onDone={done} onCancel={() => setPanel(null)} />}
      {panel?.type === 'edit' && <MeetingForm key={panel.meeting._id} meeting={panel.meeting} onDone={done} onCancel={() => setPanel(null)} />}
      {panel?.type === 'marks' && <MarksForm key={panel.meeting._id} meeting={panel.meeting} interns={interns.data.interns} onDone={done} onCancel={() => setPanel(null)} />}
      {panel?.type === 'feedback' && <FeedbackPanel meeting={panel.meeting} onClose={() => setPanel(null)} />}
      {panel?.type === 'link' && <LinkPanel meeting={panel.meeting} made={panel.made} busy={action.busy} onNew={() => makeLink(panel.meeting)} onClose={() => setPanel(null)} />}
      <ErrorText>{action.error}</ErrorText>

      {meetings.data.sessions.length === 0 ? (
        <p className="card muted">No meetings yet. Use New meeting to schedule one.</p>
      ) : (
        <ul className="mt-list">
          {meetings.data.sessions.map((m) => (
            <MeetingCard key={m._id} meeting={m} people={people} busy={action.busy} onLink={makeLink} onOpen={openPanel} onRemove={remove} />
          ))}
        </ul>
      )}
    </>
  );
}
