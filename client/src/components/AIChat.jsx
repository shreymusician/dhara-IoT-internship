// The DHARA AI chat: conversation list, replies with formatting, copy buttons,
// a composer that grows, and a clear note of which model answered.
import { createElement, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, Compass, Lightbulb, Rocket, TrendingUp } from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Markdown from './Markdown.jsx';
import { ErrorText, useAction } from './ui.jsx';
import './ai.css';

function readSse(text) {
  const events = [];
  for (const block of text.split('\n\n')) {
    let event = 'message';
    let data = '';
    for (const line of block.split('\n')) {
      if (line.startsWith('event: ')) event = line.slice(7);
      if (line.startsWith('data: ')) data += line.slice(6);
    }
    if (data) {
      try {
        events.push({ event, data: JSON.parse(data) });
      } catch {
        /* a half-sent line: the next chunk completes it */
      }
    }
  }
  return events;
}

// A random ID for one question. crypto.randomUUID() exists only on HTTPS or
// localhost; getRandomValues() also works on a plain network address.
const newRequestId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');

// Replies use codes such as "Intern-4F2A"; put back the names we may show.
// Also copes with other dash characters, lower case, and short lists ("Intern-5C09, 1907").
const DASH = '[-\\u2010-\\u2015\\u2212]';
const SHORT_LIST = new RegExp(
  `\\b(Intern|Mentor|Admin)${DASH}[0-9A-F]{4,24}(?:\\s*(?:,|and|&)\\s*(?:and\\s+)?(?=[0-9A-F]*\\d)[0-9A-F]{4,24}\\b)+`,
  'gi',
);
const withNames = (text, names) => {
  const label = (role) => role[0].toUpperCase() + role.slice(1).toLowerCase();
  const find = (role, hex) => {
    const key = `${label(role)}-${hex.toUpperCase()}`;
    if (names[key]) return names[key];
    const tail = Object.keys(names).find((code) => code.startsWith(`${label(role)}-`) && code.endsWith(hex.toUpperCase()));
    return tail ? names[tail] : null;
  };
  return String(text)
    .replace(SHORT_LIST, (run, role) =>
      run.replace(new RegExp(`\\b${role}${DASH}([0-9A-F]{4,24})\\b|\\b(?=[0-9A-F]*\\d)([0-9A-F]{4,24})\\b`, 'gi'), (found, a, b) => find(role, a ?? b) ?? found),
    )
    .replace(new RegExp(`\\b(Intern|Mentor|Admin)${DASH}([0-9A-F]{4,24})\\b`, 'gi'), (found, role, hex) => find(role, hex) ?? found);
};

const clock = (value) => (value ? new Date(value).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '');

function groupOf(value) {
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(value).setHours(0, 0, 0, 0)) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return 'Previous 7 days';
  return 'Older';
}

const touchScreen = () => window.matchMedia?.('(pointer: coarse)').matches;

function CopyButton({ text, label = 'Copy' }) {
  const [done, setDone] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    } catch {
      /* clipboard blocked: the text can still be selected by hand */
    }
  }
  return (
    <button type="button" className="quiet ai-small" onClick={copy}>
      {done ? 'Copied' : label}
    </button>
  );
}

export default function AIChat({ config, help, onSetup }) {
  const { user } = useAuth();
  const ai = config.data;
  const isReady = Boolean(ai.enabled && ai.noticeAccepted && ai.active);
  const [names, setNames] = useState({});
  const nameOf = (id) => ai.providers.find((p) => p.id === id)?.name ?? id;
  const [conversationId, setConversationId] = useState('');
  const [conversations, setConversations] = useState([]);
  const [messages, setMessages] = useState([]);
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const [listOpen, setListOpen] = useState(false);
  const [renaming, setRenaming] = useState(null); // the new title while editing, else null
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const moreRef = useRef(null);
  const [controller, setController] = useState(null);
  const [jump, setJump] = useState(false);
  const action = useAction();
  const transcript = useRef(null);
  const composer = useRef(null);
  const stick = useRef(true); // keep the newest message in view
  const opened = useRef(false);
  const current = conversations.find((item) => item.id === conversationId);

  // ---- conversations ----
  async function loadConversations() {
    const data = await api('/ai/conversations');
    setConversations(data.conversations);
    // On the first visit, continue the most recent chat.
    if (!opened.current) {
      opened.current = true;
      if (data.conversations.length) await openConversation(data.conversations[0].id);
    }
  }

  async function openConversation(id) {
    controller?.abort();
    setConversationId(id);
    setListOpen(false);
    setConfirmDelete(false);
    setRenaming(null);
    stick.current = true;
    try {
      const data = await api(`/ai/conversations/${id}/messages`);
      setNames((old) => ({ ...old, ...data.names }));
      setMessages(data.messages);
    } catch (error) {
      action.run(async () => {
        throw error;
      });
    }
  }

  // A new chat is only made on the server when the first question is sent.
  function startNew() {
    controller?.abort();
    setConversationId('');
    setMessages([]);
    setListOpen(false);
    setConfirmDelete(false);
    setRenaming(null);
    composer.current?.focus();
  }

  async function newConversation() {
    const { conversation } = await api('/ai/conversations', { method: 'POST', body: {} });
    setConversationId(conversation.id);
    setConversations((old) => [conversation, ...old]);
    return conversation.id;
  }

  const removeConversation = () =>
    action.run(async () => {
      await api(`/ai/conversations/${conversationId}`, { method: 'DELETE' });
      setConversations((old) => old.filter((item) => item.id !== conversationId));
      setConversationId('');
      setMessages([]);
      setConfirmDelete(false);
    });

  const saveTitle = () => {
    const title = (renaming ?? '').trim();
    setRenaming(null);
    if (!title || title === current?.title) return;
    action.run(async () => {
      const { conversation } = await api(`/ai/conversations/${conversationId}`, { method: 'PATCH', body: { title } });
      setConversations((old) => old.map((item) => (item.id === conversation.id ? { ...item, title: conversation.title } : item)));
    });
  };

  function exportChat() {
    const lines = messages.map((item) => `${item.role === 'user' ? 'You' : 'DHARA AI'}:\n${withNames(item.content, names)}`);
    const blob = new Blob([`${current?.title ?? 'DHARA AI chat'}\n\n${lines.join('\n\n')}\n`], { type: 'text/plain' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${(current?.title ?? 'dhara-ai-chat').replace(/[^\w-]+/g, '-').slice(0, 40)}.txt`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  // ---- sending ----
  async function send(text) {
    text = text.trim();
    if (!text || !isReady || controller) return;
    const localId = `local-${Date.now()}`;
    const replyId = `reply-${Date.now()}`;
    setMessage('');
    stick.current = true;
    const sentAt = new Date().toISOString();
    setMessages((old) => [...old, { id: localId, role: 'user', content: text, state: 'complete', createdAt: sentAt }]);
    // Changes the reply that is being written, or replaces it.
    const setReply = (change) => setMessages((old) => old.map((entry) => (entry.id === replyId ? { ...entry, ...change(entry) } : entry)));

    action.run(async () => {
      const abort = new AbortController();
      setController(abort);
      let started = false;
      try {
        // The first question starts a conversation by itself.
        const id = conversationId || (await newConversation());
        const response = await fetch(`/api/ai/conversations/${id}/messages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: text, requestId: newRequestId() }),
          signal: abort.signal,
        }).catch((error) => {
          throw abort.signal.aborted ? error : new Error('Cannot reach the server.');
        });
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw new Error(body.error || 'The AI request failed.');
        }
        const reader = response.body?.getReader();
        if (!reader) throw new Error('Streaming is not supported by this browser.');
        started = true;
        const decoder = new TextDecoder();
        let buffered = '';
        let state = 'partial';
        setMessages((old) => [...old, { id: replyId, role: 'assistant', content: '', state, createdAt: new Date().toISOString() }]);
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffered += decoder.decode(value, { stream: true });
          const blocks = buffered.split('\n\n');
          buffered = blocks.pop() || '';
          for (const block of blocks) {
            const item = readSse(`${block}\n\n`)[0];
            if (item?.event === 'message.started') {
              setNames((old) => ({ ...old, ...item.data.names }));
            } else if (item?.event === 'message.delta') {
              setReply((entry) => ({ content: entry.content + item.data.text }));
            } else if (item?.event === 'message.completed') {
              state = 'complete';
              const { provider, model, skipped } = item.data;
              setReply(() => ({ state, provider, model, skipped }));
            } else if (item?.event === 'error') {
              state = 'failed';
              setReply((entry) => ({ state, content: entry.content ? `${entry.content}\n\n${item.data.message}` : item.data.message }));
            }
          }
        }
        if (state === 'partial') setReply((entry) => ({ state: 'failed', content: entry.content || 'The reply ended early. Please try again.' }));
      } catch (error) {
        // Pressing "Stop" is not a failure.
        if (abort.signal.aborted) {
          setReply((entry) => ({ state: 'complete', content: `${entry.content}\n\n(Stopped)`.trim() }));
          return;
        }
        // Nothing was sent: give the question back so it is not lost.
        if (!started) {
          setMessages((old) => old.filter((entry) => entry.id !== localId));
          setMessage(text);
        }
        throw error;
      } finally {
        setController(null);
        config.reload(); // today's usage count
        loadConversations().catch(() => {});
      }
    });
  }

  const submit = (event) => {
    event.preventDefault();
    send(message);
  };

  function onKey(event) {
    // Enter sends and Shift+Enter adds a line; on a phone Enter always adds a line.
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && !touchScreen()) {
      event.preventDefault();
      send(message);
    }
  }

  // ---- scrolling and sizing ----
  useEffect(() => {
    if (stick.current) transcript.current?.scrollTo({ top: transcript.current.scrollHeight });
  }, [messages]);

  function onScroll() {
    const box = transcript.current;
    const near = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    stick.current = near;
    setJump(!near);
  }

  useEffect(() => {
    const box = composer.current;
    if (!box) return;
    box.style.height = 'auto';
    box.style.height = `${Math.min(box.scrollHeight, 200)}px`;
    box.style.overflowY = box.scrollHeight > 200 ? 'auto' : 'hidden';
  }, [message]);

  useEffect(() => {
    loadConversations().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The ⋯ menu closes when you click elsewhere or press Esc (and Esc then stops there).
  useEffect(() => {
    if (!menuOpen) return undefined;
    const away = (event) => {
      if (!moreRef.current?.contains(event.target)) setMenuOpen(false);
    };
    const escape = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', escape, true);
    };
  }, [menuOpen]);

  // ---- the conversation list ----
  const groups = useMemo(() => {
    const wanted = search.trim().toLowerCase();
    const shown = conversations.filter((item) => !wanted || item.title.toLowerCase().includes(wanted));
    const byGroup = new Map();
    for (const item of shown) byGroup.set(groupOf(item.updatedAt), [...(byGroup.get(groupOf(item.updatedAt)) ?? []), item]);
    return [...byGroup];
  }, [conversations, search]);

  const used = ai.usage?.used ?? 0;
  const limit = ai.usage?.limit ?? 0;
  const left = Math.max(0, limit - used);
  const firstName = (user.name ?? '').split(' ')[0];
  const answering = Boolean(controller);
  const lastIsWaiting = answering && messages.at(-1)?.role === 'user';

  const IDEA_ICONS = [TrendingUp, Compass, Lightbulb, Rocket];

  return (
    <div className={listOpen ? 'ai-shell drawer-open' : 'ai-shell'}>
      <aside className="ai-side" aria-label="Your chats">
        <div className="ai-side-top">
          <span className="ai-side-title">
            Chats <span className="count">{conversations.length}</span>
          </span>
          <button type="button" className="quiet ai-side-close" onClick={() => setListOpen(false)} aria-label="Close chat list">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <button type="button" className="quiet ai-new" onClick={startNew}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          New chat
        </button>
        {conversations.length > 4 && (
          <input type="search" placeholder="Search chats" aria-label="Search chats" value={search} onChange={(e) => setSearch(e.target.value)} />
        )}
        <nav className="ai-list" aria-label="Your chats">
          {groups.map(([label, items]) => (
            <div key={label}>
              <p className="ai-group">{label}</p>
              {items.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className={item.id === conversationId ? 'quiet ai-chat-row active' : 'quiet ai-chat-row'}
                  aria-current={item.id === conversationId ? 'true' : undefined}
                  onClick={() => openConversation(item.id)}
                >
                  {item.title}
                </button>
              ))}
            </div>
          ))}
          {!groups.length && <p className="muted small">{search ? 'No chats match.' : 'Your chats will appear here.'}</p>}
        </nav>
      </aside>
      {listOpen && <button type="button" className="quiet ai-scrim" aria-label="Close chat list" onClick={() => setListOpen(false)} />}

      <section className="ai-main">
        <header className="ai-head">
          <button type="button" className="quiet ai-menu-btn" onClick={() => setListOpen(true)} aria-label="Open your chats">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 7h16M4 12h10M4 17h16" />
            </svg>
          </button>
          <div className="ai-head-text">
            {renaming !== null ? (
              <input
                className="ai-rename"
                aria-label="Chat title"
                autoFocus
                maxLength={120}
                value={renaming}
                onChange={(e) => setRenaming(e.target.value)}
                onBlur={saveTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveTitle();
                  if (e.key === 'Escape') {
                    e.preventDefault(); // so Esc only stops renaming, not the whole window
                    setRenaming(null);
                  }
                }}
              />
            ) : (
              <h2>{current?.title ?? 'New chat'}</h2>
            )}
          </div>
          {isReady && (
            <span className="ai-status" title={`${ai.active.name} · ${ai.active.model}`}>
              <span className="ai-dot" aria-hidden="true" />
              <span className="ai-status-text">
                {ai.active.name} · {ai.active.model}
                {ai.chain.length > 1 && ` +${ai.chain.length - 1}`}
              </span>
            </span>
          )}
          {current && (
            <div className="ai-more" ref={moreRef}>
              <button type="button" className="quiet ai-more-btn" aria-haspopup="menu" aria-expanded={menuOpen} aria-label="Chat options" onClick={() => setMenuOpen(!menuOpen)}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="5" cy="12" r="1.6" />
                  <circle cx="12" cy="12" r="1.6" />
                  <circle cx="19" cy="12" r="1.6" />
                </svg>
              </button>
              {menuOpen && (
                <div className="ai-menu" role="menu">
                  <button type="button" role="menuitem" className="quiet" onClick={() => { setMenuOpen(false); setRenaming(current.title); }}>
                    Rename
                  </button>
                  {messages.length > 0 && (
                    <button type="button" role="menuitem" className="quiet" onClick={() => { setMenuOpen(false); exportChat(); }}>
                      Save as text
                    </button>
                  )}
                  <button type="button" role="menuitem" className="quiet danger" onClick={() => { setMenuOpen(false); setConfirmDelete(true); }}>
                    Delete chat
                  </button>
                </div>
              )}
            </div>
          )}
        </header>
        {confirmDelete && (
          <div className="ai-confirm" role="alert">
            <span>Delete this chat for good?</span>
            <button type="button" className="destroy ai-small" onClick={removeConversation} disabled={action.busy}>
              Delete
            </button>
            <button type="button" className="ghost ai-small" onClick={() => setConfirmDelete(false)}>
              Keep
            </button>
          </div>
        )}

        {!isReady && (
          <div className="ai-setup">
            <div>
              <strong>{ai.enabled ? 'Connect your AI to start' : 'DHARA AI is switched off'}</strong>
              <p>{ai.enabled ? 'Add your own AI key. It takes about a minute.' : 'The server has DHARA AI turned off right now.'}</p>
            </div>
            {ai.enabled && (
              <button type="button" className="quiet ai-cta" onClick={onSetup}>
                Set up my AI
              </button>
            )}
          </div>
        )}

        <div className="ai-transcript" ref={transcript} onScroll={onScroll} role="log" aria-live="polite" aria-label="Conversation">
          {!messages.length && (
            <div className="ai-empty">
              <img className="ai-orb logo" src="/dhara-ai.webp" alt="" width="88" height="88" />
              <h2>{firstName ? `Hi ${firstName}, how can I help?` : 'How can I help?'}</h2>
              <p className="muted">{help.text}</p>
              <div className="ai-ideas">
                {help.ideas.map((idea, index) => (
                  <button
                    type="button"
                    className="quiet ai-idea"
                    key={idea}
                    disabled={!isReady}
                    onClick={() => {
                      setMessage(idea);
                      composer.current?.focus();
                    }}
                  >
                    <span className="ai-idea-icon" aria-hidden="true">{createElement(IDEA_ICONS[index % IDEA_ICONS.length], { size: 18, strokeWidth: 2 })}</span>
                    <span>{idea}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((item, index) => (
            <article className={`ai-message ${item.role} ${item.state === 'failed' ? 'failed' : ''}`} key={item.id}>
              {item.role === 'assistant' && <img className="ai-avatar" src="/dhara-ai.webp" alt="" width="34" height="34" />}
              <div className="ai-bubble">
                <p className="ai-meta">
                  <strong>{item.role === 'user' ? 'You' : 'DHARA AI'}</strong>
                  {item.createdAt && <time dateTime={item.createdAt}>{clock(item.createdAt)}</time>}
                </p>
                {item.role === 'user' ? <p className="ai-text">{item.content}</p> : <Markdown text={withNames(item.content, names)} />}
                {item.role === 'assistant' && item.state !== 'partial' && (
                  <div className="ai-foot-line">
                    <CopyButton text={withNames(item.content, names)} />
                    {item.state === 'failed' && index > 0 && messages[index - 1].role === 'user' && (
                      <button type="button" className="quiet ai-small" disabled={answering} onClick={() => send(messages[index - 1].content)}>
                        Try again
                      </button>
                    )}
                    {item.state === 'complete' && item.model && (
                      <small className="muted">
                        {nameOf(item.provider)} · {item.model}
                        {item.skipped > 0 && ` (switched after ${item.skipped} ${item.skipped === 1 ? 'model' : 'models'} failed)`}
                      </small>
                    )}
                  </div>
                )}
              </div>
            </article>
          ))}
          {(lastIsWaiting || (answering && messages.at(-1)?.role === 'assistant' && !messages.at(-1).content)) && (
            <article className="ai-message assistant" aria-label="DHARA AI is answering">
              <img className="ai-avatar thinking" src="/dhara-ai.webp" alt="" width="34" height="34" />
              <div className="ai-bubble">
                <span className="ai-typing" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              </div>
            </article>
          )}
        </div>

        {jump && (
          <button
            type="button"
            className="ai-jump"
            onClick={() => {
              stick.current = true;
              transcript.current.scrollTo({ top: transcript.current.scrollHeight, behavior: 'smooth' });
            }}
          >
            <ArrowDown size={15} className="ico" aria-hidden="true" /> Latest
          </button>
        )}

        <div className="ai-dock">
          <ErrorText>{action.error}</ErrorText>
          <form className="ai-composer" onSubmit={submit}>
            <textarea
              ref={composer}
              aria-label="Message DHARA AI"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              onKeyDown={onKey}
              placeholder={isReady ? 'Ask DHARA AI…' : 'Set up your AI to start chatting'}
              rows="1"
              maxLength="4000"
              disabled={!isReady}
            />
            {answering ? (
              <button type="button" className="ai-send stop" onClick={() => controller.abort()} aria-label="Stop answering" title="Stop">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="7" y="7" width="10" height="10" rx="2" />
                </svg>
              </button>
            ) : (
              <button className="ai-send" disabled={!isReady || action.busy || !message.trim()} aria-label="Send" title="Send">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 19V6M6 11l6-6 6 6" />
                </svg>
              </button>
            )}
          </form>
          <div className="ai-foot">
            <span className="muted small">{touchScreen() ? 'AI can be wrong; check important details.' : 'Enter to send · Shift+Enter for a new line · AI can be wrong'}</span>
            {message.length > 3400 && <span className={message.length > 3900 ? 'small ai-limit hot' : 'small ai-limit'}>{message.length}/4000</span>}
            {isReady && limit > 0 && (
              <span className="ai-usage small" title="Questions you can still ask today">
                <span className="track" aria-hidden="true">
                  <span className="fill" style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} />
                </span>
                {left} of {limit} left today
              </span>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
