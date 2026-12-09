// The group chat: one room for every member. Everyone can write, attach a file and vote;
// the Cohort Admin and mentors (the upper members) also start and close polls, pin or delete
// any message, and can lock the room. The look follows DHARA AI, in violet and coral.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, BarChart3, Download, ExternalLink, Lock, LockOpen, MessageCircle, Paperclip, Pin, PinOff, Plus, Send, Trash2, X } from 'lucide-react';
import { api, apiUploadFile, useApi } from '../api.js';
import { FilePicker, MAX_BYTES, size } from '../components/FileBits.jsx';
import { ErrorText, useAction } from '../components/ui.jsx';
import { ROLE_LABELS } from '../roles.js';
import './chat.css';

const clock = (value) => new Date(value).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dayName = (value) => {
  const d = new Date(value);
  const same = (a, b) => a.toDateString() === b.toDateString();
  const now = new Date();
  if (same(d, now)) return 'Today';
  if (same(d, new Date(now.getTime() - 86_400_000))) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
};
// Every member gets their own colour, the same one for everyone, picked from their id.
const HUES = [262, 330, 12, 190, 150, 35, 290, 215];
const hueOf = (id) => HUES[[...id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % HUES.length];
const fileUrl = (m, download) => `/api/chat/files/${m.id}${download ? '?download=1' : ''}`;

function Poll({ message, onVote, onClose, canModerate, busy }) {
  const { poll } = message;
  const [picked, setPicked] = useState(null); // answers chosen but not yet sent (multiple choice)
  const mine = poll.options.flatMap((o, i) => (o.mine ? [i] : []));
  const chosen = picked ?? mine;

  function choose(index) {
    if (poll.closed || busy) return;
    if (!poll.multiple) return onVote(message, [index]);
    setPicked(chosen.includes(index) ? chosen.filter((i) => i !== index) : [...chosen, index]);
  }
  return (
    <div className="gc-poll">
      <p className="gc-poll-q">
        <BarChart3 className="ico" aria-hidden="true" /> {poll.question}
      </p>
      <small className="gc-soft">
        {poll.closed ? 'Poll closed' : poll.multiple ? 'Choose all that apply' : 'Choose one'} · {poll.total} {poll.total === 1 ? 'vote' : 'votes'}
      </small>
      <ul>
        {poll.options.map((o, i) => {
          const percent = poll.total ? Math.round((o.count / poll.total) * 100) : 0;
          return (
            <li key={i}>
              <button
                type="button"
                className={`quiet gc-option${chosen.includes(i) ? ' on' : ''}`}
                aria-pressed={chosen.includes(i)}
                disabled={poll.closed || busy}
                onClick={() => choose(i)}
              >
                <span className="gc-bar" style={{ width: `${percent}%` }} aria-hidden="true" />
                <span className="gc-option-text">{o.text}</span>
                <span className="gc-option-count">
                  {o.count} · {percent}%
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="gc-poll-actions">
        {poll.multiple && !poll.closed && picked && (
          <button type="button" className="quiet gc-btn primary" disabled={busy} onClick={() => { onVote(message, picked); setPicked(null); }}>
            Save my vote
          </button>
        )}
        {canModerate && !poll.closed && (
          <button type="button" className="quiet gc-btn" disabled={busy} onClick={() => onClose(message)}>
            Close poll
          </button>
        )}
      </div>
    </div>
  );
}

function Bubble({ message, canModerate, busy, onVote, onClose, onPin, onDelete }) {
  const staff = message.authorRole !== 'intern';
  const [confirming, setConfirming] = useState(false);
  const canDelete = canModerate || message.mine;
  return (
    <div className={`gc-message${message.mine ? ' mine' : ''}`}>
      <span className={`gc-avatar ${message.authorRole}`} style={{ '--hue': hueOf(message.authorId) }} aria-hidden="true">
        {message.authorName.trim().charAt(0).toUpperCase()}
      </span>
      <div className="gc-bubble">
        <div className="gc-meta">
          <strong style={message.mine ? undefined : { '--hue': hueOf(message.authorId) }} className={message.mine ? undefined : 'gc-name'}>{message.mine ? 'You' : message.authorName}</strong>
          {staff && <span className={`gc-role ${message.authorRole}`}>{ROLE_LABELS[message.authorRole]}</span>}
          <time dateTime={message.createdAt}>{clock(message.createdAt)}</time>
          {message.pinned && <Pin className="ico gc-pinned" aria-label="Pinned" />}
        </div>
        {message.text && <p className="gc-text">{message.text}</p>}
        {message.file && (
          <div className="gc-file">
            {message.file.isImage && (
              <a href={fileUrl(message)} target="_blank" rel="noopener noreferrer" aria-label={`Open ${message.file.name}`}>
                <img src={fileUrl(message)} alt="" loading="lazy" />
              </a>
            )}
            <div className="gc-file-row">
              <Paperclip className="ico" aria-hidden="true" />
              <span className="gc-file-name">{message.file.name}</span>
              <small className="gc-soft">{size(message.file.size)}</small>
              <a className="gc-icon" href={fileUrl(message)} target="_blank" rel="noopener noreferrer" {...(message.file.inline ? {} : { download: message.file.name })} aria-label="Open">
                <ExternalLink className="ico" />
              </a>
              <a className="gc-icon" href={fileUrl(message, true)} download={message.file.name} aria-label="Download">
                <Download className="ico" />
              </a>
            </div>
          </div>
        )}
        {message.poll && <Poll message={message} onVote={onVote} onClose={onClose} canModerate={canModerate} busy={busy} />}
        {(canModerate || canDelete) && (
          <div className="gc-tools">
            {canModerate && (
              <button type="button" className="quiet gc-tool" onClick={() => onPin(message)} disabled={busy} aria-label={message.pinned ? 'Unpin message' : 'Pin message'}>
                {message.pinned ? <PinOff className="ico" /> : <Pin className="ico" />}
              </button>
            )}
            {canDelete &&
              (confirming ? (
                <>
                  <button type="button" className="quiet gc-tool danger" onClick={() => onDelete(message)} disabled={busy}>
                    Delete?
                  </button>
                  <button type="button" className="quiet gc-tool" onClick={() => setConfirming(false)}>
                    Keep
                  </button>
                </>
              ) : (
                <button type="button" className="quiet gc-tool" onClick={() => setConfirming(true)} aria-label="Delete message">
                  <Trash2 className="ico" />
                </button>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}

function PollForm({ onDone, onCancel }) {
  const [options, setOptions] = useState(['', '']);
  const action = useAction();
  function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    action.run(async () => {
      await api('/chat/polls', {
        method: 'POST',
        body: { question: form.get('question'), multiple: form.get('multiple') === 'on', options: options.map((o) => o.trim()).filter(Boolean) },
      });
      onDone();
    });
  }
  return (
    <form className="gc-pollform" onSubmit={submit}>
      <div className="gc-pollform-head">
        <strong>New poll</strong>
        <button type="button" className="quiet gc-tool" onClick={onCancel} aria-label="Cancel poll">
          <X className="ico" />
        </button>
      </div>
      <input name="question" placeholder="Ask a question" maxLength={200} required autoFocus />
      {options.map((value, i) => (
        <input key={i} value={value} maxLength={100} placeholder={`Answer ${i + 1}`} aria-label={`Answer ${i + 1}`} onChange={(e) => setOptions(options.map((o, j) => (j === i ? e.target.value : o)))} />
      ))}
      <div className="gc-pollform-row">
        {options.length < 8 && (
          <button type="button" className="quiet gc-btn" onClick={() => setOptions([...options, ''])}>
            <Plus className="ico" /> Add answer
          </button>
        )}
        <label className="gc-check">
          <input type="checkbox" name="multiple" /> Allow several answers
        </label>
        <button type="submit" className="quiet gc-btn primary" disabled={action.busy}>
          {action.busy ? 'Posting…' : 'Post poll'}
        </button>
      </div>
      <ErrorText>{action.error}</ErrorText>
    </form>
  );
}

export default function Chat() {
  const { data, error, reload } = useApi('/chat', { live: true });
  const [older, setOlder] = useState([]);
  const [more, setMore] = useState(null); // whether even older messages exist (after "load earlier")
  const [draft, setDraft] = useState('');
  const [file, setFile] = useState(null);
  const [attaching, setAttaching] = useState(false);
  const [polling, setPolling] = useState(false);
  const [menu, setMenu] = useState(false);
  const [away, setAway] = useState(false); // scrolled up, so new messages do not pull the view down
  const scroller = useRef(null);
  const stick = useRef(true);
  const lastId = useRef(null);
  const send = useAction();
  const work = useAction();

  const messages = data ? [...older.filter((o) => !data.messages.some((m) => m.id === o.id)), ...data.messages] : [];
  const newest = messages.at(-1)?.id ?? null;

  // Follow the newest message, unless the reader has scrolled up to read older ones.
  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box || newest === lastId.current) return;
    const first = lastId.current === null;
    lastId.current = newest;
    if (first || stick.current) box.scrollTop = box.scrollHeight;
    else setAway(true);
  }, [newest]);

  function onScroll() {
    const box = scroller.current;
    stick.current = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    if (stick.current) setAway(false);
  }
  const jump = () => {
    scroller.current.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
    setAway(false);
  };

  useEffect(() => {
    if (!menu) return undefined;
    const close = () => setMenu(false);
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [menu]);

  if (!data) return error ? <ErrorText>{error}</ErrorText> : <p className="loading">Loading…</p>;
  const canPost = data.canModerate || !data.locked;
  const hasMore = more ?? data.hasMore;

  async function loadEarlier() {
    const box = scroller.current;
    const before = box.scrollHeight;
    const page = await api(`/chat?before=${messages[0].id}`);
    setOlder((old) => [...page.messages, ...old]);
    setMore(page.hasMore);
    requestAnimationFrame(() => (box.scrollTop = box.scrollHeight - before)); // keep the place in the list
  }

  function submit(event) {
    event.preventDefault();
    const text = draft.trim();
    if (!text && !file) return;
    stick.current = true;
    send.run(async () => {
      if (file) {
        if (file.size > MAX_BYTES) throw new Error('That file is too big. The limit is 10 MB.');
        await apiUploadFile('/chat/files', file, { filename: file.name, text });
      } else {
        await api('/chat/messages', { method: 'POST', body: { text } });
      }
      setDraft('');
      setFile(null);
      setAttaching(false);
      reload();
    });
  }
  const onKey = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit(e);
    }
  };
  const act = (task) => work.run(async () => { await task(); reload(); });
  const vote = (m, options) => act(() => api(`/chat/polls/${m.id}/vote`, { method: 'POST', body: { options } }));
  const closePoll = (m) => act(() => api(`/chat/polls/${m.id}/close`, { method: 'POST', body: {} }));
  const pin = (m) => act(() => api(`/chat/messages/${m.id}/pin`, { method: 'PATCH', body: { pinned: !m.pinned } }));
  const remove = (m) => act(async () => {
    await api(`/chat/messages/${m.id}`, { method: 'DELETE' });
    setOlder((old) => old.filter((o) => o.id !== m.id));
  });
  const toggleLock = () => act(() => api('/chat/lock', { method: 'PUT', body: { locked: !data.locked } }));

  let lastDay = '';
  return (
    <section className="gc" aria-label="Group chat">
      <header className="gc-head">
        <span className="gc-orb" aria-hidden="true">
          <MessageCircle />
        </span>
        <div className="gc-head-text">
          <h1>Group chat</h1>
          <p>Everyone in the internship, together</p>
        </div>
        {data.locked && (
          <span className="gc-pill">
            <Lock className="ico" aria-hidden="true" /> Locked
          </span>
        )}
        {data.canModerate && (
          <div className="gc-more" onPointerDown={(e) => e.stopPropagation()}>
            <button type="button" className="quiet gc-btn" onClick={() => setMenu(!menu)} aria-expanded={menu}>
              Manage
            </button>
            {menu && (
              <div className="gc-menu">
                <button type="button" className="quiet" onClick={() => { setPolling(true); setMenu(false); }}>
                  <BarChart3 className="ico" /> Create a poll
                </button>
                <button type="button" className="quiet" onClick={() => { toggleLock(); setMenu(false); }}>
                  {data.locked ? <LockOpen className="ico" /> : <Lock className="ico" />} {data.locked ? 'Unlock the chat' : 'Lock the chat'}
                </button>
              </div>
            )}
          </div>
        )}
      </header>

      {data.pinned.length > 0 && (
        <div className="gc-pins" aria-label="Pinned messages">
          <Pin className="ico" aria-hidden="true" />
          <ul>
            {data.pinned.map((m) => (
              <li key={m.id}>
                <strong>{m.authorName}:</strong> {m.text || m.poll?.question || m.file?.name}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="gc-transcript" ref={scroller} onScroll={onScroll} role="log" aria-live="polite">
        {hasMore && (
          <button type="button" className="quiet gc-btn gc-earlier" onClick={loadEarlier}>
            Load earlier messages
          </button>
        )}
        {messages.length === 0 && (
          <div className="gc-empty">
            <span className="gc-orb big" aria-hidden="true">
              <MessageCircle />
            </span>
            <h2>Say hello</h2>
            <p>This is the room for the whole internship. Share updates, files and ideas.</p>
          </div>
        )}
        {messages.map((m) => {
          const day = dayName(m.createdAt);
          const divider = day !== lastDay;
          lastDay = day;
          return (
            <div key={m.id} className="gc-row">
              {divider && <div className="gc-day"><span>{day}</span></div>}
              <Bubble message={m} canModerate={data.canModerate} busy={work.busy} onVote={vote} onClose={closePoll} onPin={pin} onDelete={remove} />
            </div>
          );
        })}
      </div>
      {away && (
        <button type="button" className="quiet gc-btn gc-jump" onClick={jump}>
          <ArrowDown className="ico" /> New messages
        </button>
      )}
      <ErrorText>{work.error}</ErrorText>

      {polling && <PollForm onCancel={() => setPolling(false)} onDone={() => { setPolling(false); reload(); }} />}

      {canPost ? (
        <form className="gc-composer" onSubmit={submit}>
          {attaching && <FilePicker file={file} onPick={setFile} disabled={send.busy} />}
          {file && !attaching && <p className="gc-chip"><Paperclip className="ico" /> {file.name} <button type="button" className="quiet gc-tool" onClick={() => setFile(null)} aria-label="Remove file"><X className="ico" /></button></p>}
          <div className="gc-inputrow">
            <button type="button" className="quiet gc-icon-btn" onClick={() => setAttaching(!attaching)} aria-label="Attach a file" aria-pressed={attaching}>
              <Paperclip className="ico" />
            </button>
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKey}
              rows={1}
              maxLength={file ? 500 : 2000}
              placeholder={file ? 'Add a caption (optional)' : 'Write a message…'}
              aria-label="Message"
            />
            <button type="submit" className="quiet gc-send" disabled={send.busy || (!draft.trim() && !file)} aria-label="Send">
              <Send className="ico" />
            </button>
          </div>
          <ErrorText>{send.error}</ErrorText>
        </form>
      ) : (
        <p className="gc-locked-note">
          <Lock className="ico" aria-hidden="true" /> The chat is locked right now. Only mentors can post. You can still read and vote.
        </p>
      )}
    </section>
  );
}
