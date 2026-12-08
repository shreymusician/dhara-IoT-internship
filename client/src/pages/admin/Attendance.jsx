// Meetings and attendance. Staff schedule a meeting with its link; when it is over they make
// a check-in link that works for five minutes and paste it into the meeting chat. Interns who
// open it and confirm who they are (and rate the meeting) are marked present by themselves,
// and whoever is left when it expires is marked absent. Marks can still be fixed by hand.
import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Link2 } from 'lucide-react';
import { api, useApi } from '../../api.js';
import './../../components/stars.css';
import { Stars } from '../../components/Stars.jsx';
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

  const count = (m, status) => m.records.filter((r) => r.status === status).length;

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

      <section className="card table-wrap">
        {meetings.data.sessions.length === 0 ? (
          <p className="muted">No meetings yet. Use New meeting to schedule one.</p>
        ) : (
          <table className="stack">
            <thead>
              <tr>
                <th>When</th>
                <th>Meeting</th>
                <th>Present</th>
                <th>Late</th>
                <th>Absent</th>
                <th>Rating</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {meetings.data.sessions.map((m) => (
                <tr key={m._id}>
                  <td>
                    {dueText(m.date)}
                    {m.time && <div className="small muted">{clock(m.time)}</div>}
                  </td>
                  <td data-label="Meeting">
                    {m.title}
                    {m.link && (
                      <div className="small">
                        <a href={m.link} target="_blank" rel="noreferrer">
                          <ExternalLink size={13} className="ico" aria-hidden="true" /> Meeting link
                        </a>
                      </div>
                    )}
                    {m.linkOpen && (
                      <div className="small checkin-live">
                        <Link2 size={13} className="ico" aria-hidden="true" /> Check-in open until {dateTimeText(m.linkExpiresAt)}
                      </div>
                    )}
                  </td>
                  <td data-label="Present">{count(m, 'present')}</td>
                  <td data-label="Late">{count(m, 'late')}</td>
                  <td data-label="Absent">{count(m, 'absent')}</td>
                  <td data-label="Rating">{m.averageRating ? <><Stars value={m.averageRating} size={14} /> <span className="small muted">{m.averageRating} ({m.ratings})</span></> : <span className="muted">-</span>}</td>
                  <td data-label="">
                    <div className="actions">
                      <button className="btn-send" onClick={() => makeLink(m)} disabled={action.busy}>
                        Check-in link
                      </button>
                      <button className="btn-download" onClick={() => setPanel({ type: 'feedback', meeting: m })}>
                        Feedback
                      </button>
                      <button className="btn-edit" onClick={() => setPanel({ type: 'marks', meeting: m })}>
                        Marks
                      </button>
                      <button className="btn-edit" onClick={() => setPanel({ type: 'edit', meeting: m })}>
                        Edit
                      </button>
                      <button className="danger" onClick={() => remove(m)} disabled={action.busy}>
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
