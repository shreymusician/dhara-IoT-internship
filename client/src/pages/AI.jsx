// DHARA AI: a personal assistant for every account, using that person's own key.
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, useApi } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Analytics, MyPoints } from '../components/AIPoints.jsx';
import AIProviders from '../components/AIProviders.jsx';
import { ErrorText, Loading, PageHead, useAction } from '../components/ui.jsx';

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
      } catch {}
    }
  }
  return events;
}

// A random ID for one question. crypto.randomUUID() exists only on HTTPS or
// localhost; getRandomValues() also works on a plain network address.
const newRequestId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');

// What the assistant offers each kind of account.
const HELP = {
  intern: {
    text: 'Your study coach: check your progress, learn from the resources and get unstuck.',
    ideas: [
      'How am I doing in the internship?',
      'Explain a topic from our resources, then quiz me on it',
      'Give me a hint for my open assignment',
      'How can I improve my skills and contribute more?',
    ],
  },
  mentor: {
    text: 'Your teaching assistant: plan lessons, personalise learning and invent activities.',
    ideas: [
      'Which interns need support right now, and how can I help?',
      'Draft a two-week learning schedule for an intern who is behind',
      'Suggest interesting topics for the next session',
      'Give me three hands-on activity ideas with ESP32',
    ],
  },
  admin: {
    text: 'Your assistant for leading the cohort: teaching help and an overview of how everyone is doing.',
    ideas: [
      'Summarise how the cohort is doing this week',
      'Which interns need support, and why?',
      'How are mentors contributing, and where can they get help?',
      'Give me activity ideas for the whole cohort',
    ],
  },
};

// Replies use codes such as "Intern-4F2A"; put back the names we may show.
const withNames = (text, names) =>
  text.replace(/(Intern|Mentor|Admin)-[0-9A-F]{4,24}/g, (code) => names[code] ?? code);

export default function AI() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const pointsLabel = user.role === 'admin' ? 'Analytics' : 'My points';
  const tabs = [
    ['chat', 'Chat'],
    ['points', pointsLabel],
    ['setup', 'Setup'],
  ];
  const tab = tabs.some(([id]) => id === params.get('tab')) ? params.get('tab') : 'chat';
  const open = (id) => setParams(id === 'chat' ? {} : { tab: id }, { replace: true });
  const config = useApi('/ai/config', { live: false });
  const isReady = Boolean(config.data?.enabled && config.data.noticeAccepted && config.data.active);

  return (
    <>
      <PageHead title="DHARA AI" text={HELP[user.role].text} />
      <div className="tabs" role="tablist">
        {tabs.map(([id, label]) => (
          <button
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={tab === id ? '' : 'ghost'}
            key={id}
            onClick={() => {
              open(id);
              config.reload(); // the setup may have changed
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'setup' && <AIProviders onReady={config.reload} />}
      {tab === 'points' && (user.role === 'admin' ? <Analytics ready={isReady} /> : <MyPoints />)}
      {tab === 'chat' &&
        (config.data ? (
          <Chat config={config} ideas={HELP[user.role].ideas} onSetup={() => open('setup')} />
        ) : (
          <Loading error={config.error} />
        ))}
    </>
  );
}

function Chat({ config, ideas, onSetup }) {
  const ai = config.data;
  const isReady = Boolean(ai.enabled && ai.noticeAccepted && ai.active);
  const [names, setNames] = useState({});
  const nameOf = (id) => ai.providers.find((p) => p.id === id)?.name ?? id;
  const [conversationId, setConversationId] = useState('');
  const [conversations, setConversations] = useState([]);
  const [messages, setMessages] = useState([]);
  const [message, setMessage] = useState('');
  const [creating, setCreating] = useState(false);
  const [generationController, setGenerationController] = useState(null);
  const action = useAction();
  const transcript = useRef(null);

  async function loadConversations(preferredId) {
    const data = await api('/ai/conversations');
    setConversations(data.conversations);
    if (!preferredId && data.conversations.length) {
      await openConversation(data.conversations[0].id);
    }
  }

  async function newConversation() {
    const { conversation } = await api('/ai/conversations', { method: 'POST', body: {} });
    setConversationId(conversation.id);
    setConversations((old) => [conversation, ...old]);
    return conversation.id;
  }

  async function createConversation() {
    setCreating(true);
    await action.run(async () => {
      generationController?.abort();
      await newConversation();
      setMessages([]);
    });
    setCreating(false);
  }

  async function openConversation(id) {
    if (generationController) generationController.abort();
    setConversationId(id);
    try {
      const data = await api(`/ai/conversations/${id}/messages`);
      setNames((old) => ({ ...old, ...data.names }));
      setMessages(data.messages);
    } catch (error) {
      action.run(async () => { throw error; });
    }
  }

  async function deleteConversation(id) {
    await action.run(async () => {
      await api(`/ai/conversations/${id}`, { method: 'DELETE' });
      setConversations((old) => old.filter((item) => item.id !== id));
      if (conversationId === id) {
        setConversationId('');
        setMessages([]);
      }
    });
  }

  async function send(event) {
    event.preventDefault();
    if (!message.trim() || !isReady) return;
    const text = message.trim();
    const localId = `local-${Date.now()}`;
    const replyId = `reply-${Date.now()}`;
    setMessage('');
    setMessages((old) => [...old, { id: localId, role: 'user', content: text, state: 'complete' }]);
    // Changes the reply that is being written, or replaces it.
    const setReply = (change) =>
      setMessages((old) => old.map((entry) => (entry.id === replyId ? { ...entry, ...change(entry) } : entry)));

    action.run(async () => {
      const controller = new AbortController();
      setGenerationController(controller);
      let started = false;
      try {
        // The first question starts a conversation by itself.
        const id = conversationId || (await newConversation());
        const response = await fetch(`/api/ai/conversations/${id}/messages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: text, requestId: newRequestId() }),
          signal: controller.signal,
        }).catch((error) => {
          throw controller.signal.aborted ? error : new Error('Cannot reach the server.');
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
        setMessages((old) => [...old, { id: replyId, role: 'assistant', content: '', state }]);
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
        if (state === 'partial') setReply((entry) => ({ content: entry.content || 'The reply ended early. Please try again.' }));
      } catch (error) {
        // Pressing "Stop" is not a failure.
        if (controller.signal.aborted) {
          setReply((entry) => ({ content: `${entry.content}\n\n(Stopped)`.trim() }));
          return;
        }
        // Nothing was sent: give the question back so it is not lost.
        if (!started) {
          setMessages((old) => old.filter((entry) => entry.id !== localId));
          setMessage(text);
        }
        throw error;
      } finally {
        setGenerationController(null);
        config.reload(); // today's usage count
      }
    });
  }

  useEffect(() => {
    transcript.current?.scrollTo({ top: transcript.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    loadConversations(conversationId).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.data]);

  return (
    <div className="ai-layout">
      <aside className="card ai-conversations">
        <h2>Conversations</h2>
        <button className="ghost" onClick={createConversation} disabled={creating}>
          {creating ? 'Creating…' : 'New conversation'}
        </button>
        {conversations.map((item) => (
          <div className="ai-conversation-row" key={item.id}>
            <button
              type="button"
              className={item.id === conversationId ? 'ai-conversation active' : 'ai-conversation'}
              onClick={() => openConversation(item.id)}
            >
              {item.title}
            </button>
            <button
              type="button"
              className="ghost ai-delete"
              aria-label={`Delete ${item.title}`}
              onClick={() => deleteConversation(item.id)}
              disabled={action.busy}
            >
              ✕
            </button>
          </div>
        ))}
      </aside>
      <section className="card ai-chat">
        {!isReady && (
          <div className="notice ai-setup">
            <p>
              {ai.enabled
                ? 'Connect your own AI key to start chatting. It takes about a minute.'
                : 'DHARA AI is currently switched off on this server.'}
            </p>
            {ai.enabled && (
              <button type="button" onClick={onSetup}>
                Set up my AI
              </button>
            )}
          </div>
        )}
        <div className="ai-transcript" ref={transcript} aria-live="polite">
          {!messages.length && (
            <>
              <p className="muted">Ask anything, or start with one of these:</p>
              <div className="ai-ideas">
                {ideas.map((idea) => (
                  <button type="button" className="ghost" key={idea} onClick={() => setMessage(idea)} disabled={!isReady}>
                    {idea}
                  </button>
                ))}
              </div>
            </>
          )}
          {messages.map((item) => (
            <article className={`ai-message ${item.role}`} key={item.id}>
              <strong>{item.role === 'user' ? 'You' : 'DHARA AI'}</strong>
              <p>{item.role === 'user' ? item.content : withNames(item.content, names)}</p>
              {item.role === 'assistant' && item.state === 'complete' && item.model && (
                <small className="muted">
                  {nameOf(item.provider)} · {item.model}
                  {item.skipped > 0 && ` (switched after ${item.skipped} ${item.skipped === 1 ? 'model' : 'models'} failed)`}
                </small>
              )}
            </article>
          ))}
          {generationController && <p className="muted">DHARA AI is answering…</p>}
        </div>
        <ErrorText>{action.error}</ErrorText>
        <form className="ai-composer" onSubmit={send}>
          <textarea
            aria-label="Message DHARA AI"
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="Write a message…"
            rows="3"
            maxLength="4000"
            disabled={!isReady}
          />
          {generationController ? (
            <button type="button" className="ghost" onClick={() => generationController.abort()}>
              Stop
            </button>
          ) : (
            <button disabled={!isReady || action.busy || !message.trim()}>Send</button>
          )}
        </form>
        <p className="muted small">
          AI can be wrong; check important details.
          {isReady &&
            ` First choice: ${ai.active.name} · ${ai.active.model} (${ai.chain.length - 1} backups) · today ${ai.usage.used}/${ai.usage.limit}`}
        </p>
      </section>
    </div>
  );
}
