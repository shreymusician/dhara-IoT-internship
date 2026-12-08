// The Agenda: a month calendar with your own events and reminders, plus the assignment
// deadlines that concern you. Everything here is private to the person who is logged in.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Check, ChevronLeft, ChevronRight, ClipboardList, ExternalLink, Pencil, Trash2, Video } from 'lucide-react';
import { api, useApi } from '../api.js';
import { Select } from '../components/fields.jsx';
import { ErrorText, Loading, PageHead, StatusBadge, useAction } from '../components/ui.jsx';
import './agenda.css';

const KINDS = [
  { value: 'event', label: 'Event' },
  { value: 'meeting', label: 'Meeting' },
  { value: 'reminder', label: 'Reminder' },
  { value: 'deadline', label: 'Deadline' },
];
const KIND_LABEL = { ...Object.fromEntries(KINDS.map((k) => [k.value, k.label])), assignment: 'Assignment due' };
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// Dates travel as "YYYY-MM-DD" text. These helpers use the local calendar, never UTC,
// so a date never slips by a day.
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (text) => {
  const [y, m, d] = text.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (text, n) => {
  const d = parse(text);
  d.setDate(d.getDate() + n);
  return ymd(d);
};
const longDay = (text) => parse(text).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDay = (text) => parse(text).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const monthName = (text) => parse(text).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
const clock = (time) => {
  if (!time) return 'All day';
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'am' : 'pm'}`;
};

// The six weeks shown for a month, starting on the Sunday on or before the 1st.
function gridFor(monthStart) {
  const first = parse(monthStart);
  const start = addDays(monthStart, -first.getDay());
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

// Turns events and deadlines into one list with the same shape.
function entries({ events = [], deadlines = [], meetings = [] }) {
  return [
    ...meetings.map((m) => ({ ...m, type: 'meeting', kind: 'meeting', key: `m${m.id}`, done: false })),
    ...deadlines.map((d) => ({ ...d, type: 'assignment', kind: 'assignment', key: `a${d.id}`, time: '', done: d.status === 'approved' || d.status === 'submitted' })),
    ...events.map((e) => ({ ...e, type: 'event', key: `e${e.id}` })),
  ];
}

const byTime = (a, b) => (a.time || '').localeCompare(b.time || '') || a.title.localeCompare(b.title);

function EventForm({ initial, date, onSaved, onCancel }) {
  const action = useAction();
  const [form, setForm] = useState({
    title: initial?.title ?? '',
    kind: initial?.kind ?? 'event',
    date: initial?.date ?? date,
    time: initial?.time ?? '',
    note: initial?.note ?? '',
  });
  const first = useRef(null);
  useEffect(() => first.current?.focus(), []);
  const set = (field) => (event) => setForm((old) => ({ ...old, [field]: event.target.value }));

  function submit(event) {
    event.preventDefault();
    action.run(async () => {
      await (initial
        ? api(`/agenda/${initial.id}`, { method: 'PATCH', body: form })
        : api('/agenda', { method: 'POST', body: form }));
      onSaved(form.date);
    });
  }

  return (
    <form className="agenda-form" onSubmit={submit}>
      <h3>{initial ? 'Edit entry' : 'New entry'}</h3>
      <label>
        <span>What is it?</span>
        <input ref={first} value={form.title} onChange={set('title')} maxLength={120} required placeholder="e.g. Sensor lab, submit report" />
      </label>
      <Select label="Type" name="kind" options={KINDS} value={form.kind} onChange={set('kind')} required hideOptional />
      <div className="agenda-two">
        <label>
          <span>Date</span>
          <input type="date" value={form.date} onChange={set('date')} required />
        </label>
        <label>
          <span>
            Time <span className="optional">(optional)</span>
          </span>
          <input type="time" value={form.time} onChange={set('time')} />
        </label>
      </div>
      <label>
        <span>
          Note <span className="optional">(optional)</span>
        </span>
        <textarea rows={2} value={form.note} onChange={set('note')} maxLength={500} />
      </label>
      <ErrorText>{action.error}</ErrorText>
      <div className="actions">
        <button type="submit" className="btn-save" disabled={action.busy}>
          {action.busy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Item({ item, onEdit, onChanged }) {
  const action = useAction();
  const [sure, setSure] = useState(false);
  const isEvent = item.type === 'event';

  const toggle = () => action.run(async () => {
    await api(`/agenda/${item.id}`, { method: 'PATCH', body: { done: !item.done } });
    onChanged();
  });
  const remove = () => action.run(async () => {
    await api(`/agenda/${item.id}`, { method: 'DELETE' });
    onChanged();
  });

  return (
    <li className={`agenda-item${item.done ? ' done' : ''}`} data-kind={item.kind}>
      {isEvent ? (
        <button type="button" className={`quiet agenda-tick${item.done ? ' on' : ''}`} onClick={toggle} disabled={action.busy} aria-pressed={item.done} aria-label={item.done ? `Mark ${item.title} as not done` : `Mark ${item.title} as done`}>
          {item.done && <Check size={14} strokeWidth={3} aria-hidden="true" />}
        </button>
      ) : (
        <span className="agenda-tick static" aria-hidden="true">
          {item.type === 'meeting' ? <Video size={15} /> : <ClipboardList size={15} />}
        </span>
      )}
      <div className="agenda-main">
        <strong>{item.title}</strong>
        <span className="small muted">
          {isEvent || item.type === 'meeting' ? clock(item.time) : item.topic}
          <span className="agenda-kind"> · {item.type === 'meeting' ? 'Class meeting' : KIND_LABEL[item.kind]}</span>
          {item.type === 'assignment' && item.people > 0 && ` · ${item.people} ${item.people === 1 ? 'intern' : 'interns'}`}
        </span>
        {item.note && <p className="small agenda-note">{item.note}</p>}
        {action.error && <ErrorText>{action.error}</ErrorText>}
      </div>
      <div className="agenda-side">
        {!isEvent && item.status && <StatusBadge status={item.status} />}
        {item.type === 'meeting' && item.link && (
          <a href={item.link} target="_blank" rel="noreferrer" className="small agenda-join">
            Join <ExternalLink size={13} className="ico" aria-hidden="true" />
          </a>
        )}
        {item.type === 'assignment' && (
          <Link to={item.link} className="small">
            Open
          </Link>
        )}
        {isEvent && !sure && (
          <>
            <button type="button" className="quiet agenda-icon" onClick={() => onEdit(item)} aria-label={`Edit ${item.title}`} title="Edit">
              <Pencil size={16} aria-hidden="true" />
            </button>
            <button type="button" className="quiet agenda-icon danger" onClick={() => setSure(true)} aria-label={`Delete ${item.title}`} title="Delete">
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </>
        )}
        {isEvent && sure && (
          <span className="agenda-sure">
            Delete?
            <button type="button" className="quiet agenda-yes" onClick={remove} disabled={action.busy}>
              Yes
            </button>
            <button type="button" className="quiet agenda-no" onClick={() => setSure(false)}>
              No
            </button>
          </span>
        )}
      </div>
    </li>
  );
}

export default function Agenda() {
  const todayLocal = ymd(new Date());
  const [selected, setSelected] = useState(todayLocal);
  const [monthStart, setMonthStart] = useState(`${todayLocal.slice(0, 8)}01`);
  const [editing, setEditing] = useState(null); // null, 'new', or an event being changed
  const cells = useMemo(() => gridFor(monthStart), [monthStart]);
  const range = `from=${cells[0]}&to=${cells[41]}`;
  const month = useApi(`/agenda?${range}`);
  const upcoming = useApi('/agenda/upcoming');
  const grid = useRef(null);
  const today = month.data?.today ?? todayLocal;

  const byDate = useMemo(() => {
    const map = new Map();
    for (const item of entries(month.data ?? {})) map.set(item.date, [...(map.get(item.date) ?? []), item]);
    for (const list of map.values()) list.sort(byTime);
    return map;
  }, [month.data]);

  const goTo = (date) => {
    setSelected(date);
    setMonthStart(`${date.slice(0, 8)}01`);
    setEditing(null);
  };
  const shiftMonth = (n) => {
    const d = parse(monthStart);
    d.setMonth(d.getMonth() + n);
    const next = ymd(d);
    setMonthStart(next);
    // Keep the same day number where the new month has it.
    const day = Math.min(parse(selected).getDate(), new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate());
    setSelected(`${next.slice(0, 8)}${pad(day)}`);
    setEditing(null);
  };
  const reload = () => {
    month.reload();
    upcoming.reload();
  };

  // Arrow keys move around the calendar; Home/End jump to the start/end of the month.
  function onKey(event) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    let next = null;
    if (step) next = addDays(selected, step);
    else if (event.key === 'Home') next = monthStart;
    else if (event.key === 'End') next = addDays(`${monthStart.slice(0, 8)}01`, new Date(parse(monthStart).getFullYear(), parse(monthStart).getMonth() + 1, 0).getDate() - 1);
    if (!next) return;
    event.preventDefault();
    goTo(next);
    requestAnimationFrame(() => grid.current?.querySelector(`[data-date='${next}']`)?.focus());
  }

  const dayItems = byDate.get(selected) ?? [];
  const next = useMemo(
    () => [...entries(upcoming.data ?? {})].sort((a, b) => a.date.localeCompare(b.date) || byTime(a, b)).slice(0, 8),
    [upcoming.data],
  );
  const monthCount = cells.reduce((sum, d) => sum + (d.startsWith(monthStart.slice(0, 7)) ? (byDate.get(d)?.length ?? 0) : 0), 0);

  return (
    <>
      <PageHead title="Agenda & Meetings" text="Your calendar: meetings, events, reminders and assignment deadlines in one place." />

      <div className="agenda">
        <section className="card agenda-calendar" aria-label="Calendar">
          <div className="agenda-bar">
            <button type="button" className="quiet agenda-nav" onClick={() => shiftMonth(-1)} aria-label="Previous month">
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
            <h2 aria-live="polite">{monthName(monthStart)}</h2>
            <button type="button" className="quiet agenda-nav" onClick={() => shiftMonth(1)} aria-label="Next month">
              <ChevronRight size={20} aria-hidden="true" />
            </button>
            <button type="button" className="ghost agenda-today" onClick={() => goTo(today)}>
              Today
            </button>
          </div>

          <div className="agenda-week" aria-hidden="true">
            {WEEKDAYS.map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
          <div className="agenda-grid" ref={grid} role="grid" aria-label={monthName(monthStart)} onKeyDown={onKey}>
            {cells.map((date) => {
              const list = byDate.get(date) ?? [];
              const inMonth = date.startsWith(monthStart.slice(0, 7));
              const late = list.some((i) => i.status === 'overdue');
              return (
                <button
                  key={date}
                  type="button"
                  role="gridcell"
                  data-date={date}
                  className={`quiet agenda-day${inMonth ? '' : ' out'}${date === today ? ' today' : ''}${date === selected ? ' selected' : ''}`}
                  tabIndex={date === selected ? 0 : -1}
                  aria-selected={date === selected}
                  aria-label={`${longDay(date)}${date === today ? ', today' : ''}, ${list.length === 0 ? 'nothing planned' : `${list.length} ${list.length === 1 ? 'entry' : 'entries'}`}`}
                  onClick={() => { setSelected(date); setEditing(null); if (!inMonth) setMonthStart(`${date.slice(0, 8)}01`); }}
                >
                  <span className="agenda-num">{parse(date).getDate()}</span>
                  <span className="agenda-chips" aria-hidden="true">
                    {list.slice(0, 3).map((i) => (
                      <span key={i.key} className={`agenda-chip${i.done ? ' done' : ''}${i.status === 'overdue' ? ' late' : ''}`} data-kind={i.kind}>
                        <span>{i.title}</span>
                      </span>
                    ))}
                    {list.length > 3 && <span className="agenda-more">+{list.length - 3}</span>}
                  </span>
                  {late && <span className="visually-hidden">Overdue work</span>}
                </button>
              );
            })}
          </div>

          <ul className="agenda-legend" aria-label="Colour key">
            {[...KINDS.map((k) => k.value), 'assignment'].map((kind) => (
              <li key={kind} data-kind={kind}>
                <i aria-hidden="true" /> {KIND_LABEL[kind]}
              </li>
            ))}
          </ul>
          {month.error && !month.data && <Loading error={month.error} />}
          {!month.data && !month.error && <p className="loading">Loading…</p>}
        </section>

        <div className="agenda-aside">
          <section className="card agenda-day-panel" aria-label={`Plans for ${longDay(selected)}`}>
            <div className="agenda-day-head">
              <div>
                <h2>{longDay(selected)}</h2>
                <p className="small muted">
                  {selected === today ? 'Today · ' : ''}
                  {dayItems.length === 0 ? 'Nothing planned' : `${dayItems.length} ${dayItems.length === 1 ? 'entry' : 'entries'}`}
                  {' · '}
                  {monthCount} in {parse(monthStart).toLocaleDateString('en-IN', { month: 'long' })}
                </p>
              </div>
              {editing === null && (
                <button type="button" className="btn-add" onClick={() => setEditing('new')}>
                  Add
                </button>
              )}
            </div>

            {editing !== null && (
              <EventForm
                key={editing === 'new' ? `new-${selected}` : editing.id}
                initial={editing === 'new' ? null : editing}
                date={selected}
                onCancel={() => setEditing(null)}
                onSaved={(date) => { reload(); goTo(date); }}
              />
            )}

            {dayItems.length === 0 && editing === null && (
              <p className="agenda-empty">
                <CalendarDays size={28} aria-hidden="true" />
                <span>Nothing on this day. Use Add to plan something.</span>
              </p>
            )}
            <ul className="agenda-list">
              {dayItems.map((item) => (
                <Item key={item.key} item={item} onEdit={setEditing} onChanged={reload} />
              ))}
            </ul>
          </section>

          <section className="card" aria-label="Coming up">
            <h2>Coming up</h2>
            {upcoming.data && next.length === 0 && <p className="muted small">Nothing in the next 30 days.</p>}
            <ul className="agenda-upcoming">
              {next.map((item) => (
                <li key={item.key} data-kind={item.kind}>
                  <button type="button" className="quiet agenda-jump" onClick={() => goTo(item.date)}>
                    <i aria-hidden="true" />
                    <span>
                      <strong>{item.title}</strong>
                      <small className="muted">
                        {item.date === today ? 'Today' : item.date === addDays(today, 1) ? 'Tomorrow' : shortDay(item.date)}
                        {item.time ? ` · ${clock(item.time)}` : ''}
                      </small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
