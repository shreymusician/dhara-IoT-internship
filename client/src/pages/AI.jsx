import { useEffect, useRef, useState } from 'react';
import { api, useApi } from '../api.js';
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

export default function AI() {
  const config = useApi('/ai/config', { live: false });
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

  async function createConversation() {
    setCreating(true);
    try {
      const data = await api('/ai/conversations', { method: 'POST', body: { title: 'New conversation' } });
      setConversationId(data.conversation.id);
      setMessages([]);
      await loadConversations(data.conversation.id);
    } catch (error) {
      action.run(async () => { throw error; });
    } finally {
      setCreating(false);
    }
  }

  async function openConversation(id) {
    if (generationController) generationController.abort();
    setConversationId(id);
    try {
      const data = await api(`/ai/conversations/${id}/messages`);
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

  async function acceptNotice() {
    await action.run(async () => {
      await api('/ai/preferences', {
        method: 'PUT',
        body: {
          provider: 'cloudflare',
          model: config.data.providers[0].models[0].id,
          noticeVersion: 'ai-notice-v1',
          accepted: true,
        },
      });
      config.reload();
    });
  }

  async function send(event) {
    event.preventDefault();
    if (!message.trim() || !conversationId) return;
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
        const response = await fetch(`/api/ai/conversations/${conversationId}/messages`, {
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
            if (item?.event === 'message.delta') {
              setReply((entry) => ({ content: entry.content + item.data.text }));
            } else if (item?.event === 'message.completed') {
              state = 'complete';
              setReply(() => ({ state }));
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
    if (!config.data) return;
    loadConversations(conversationId).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.data]);

  if (!config.data) return <Loading error={config.error} />;

  const ai = config.data;
  return (
    <>
      <PageHead title="DHARA AI" text="A private AI workspace for approved accounts." />
      {!ai.enabled ? (
        <section className="card ai-notice">
          <h2>AI is not enabled yet</h2>
          <p>DHARA AI is currently disabled while provider eligibility and privacy terms are reviewed.</p>
        </section>
      ) : (
        <div className="ai-layout">
          {!ai.noticeAccepted && (
            <section className="card ai-notice ai-consent">
              <h2>AI notice and consent</h2>
              <p>
                Your messages may be sent to the selected third-party provider and retained according to that provider&apos;s terms.
                DHARA stores the conversation and can delete it in this portal, but provider-side records may remain.
              </p>
              <button onClick={acceptNotice} disabled={action.busy}>Accept notice and continue</button>
              <ErrorText>{action.error}</ErrorText>
            </section>
          )}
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
                  Delete
                </button>
              </div>
            ))}
          </aside>
          <section className="card ai-chat">
            {(!ai.noticeAccepted || ai.credential?.status !== 'valid') && (
              <p className="notice">
                {!ai.noticeAccepted
                  ? 'Accept the notice and test a Cloudflare credential to enable chat.'
                  : 'Save and test a valid Cloudflare credential in My account to enable chat.'}
              </p>
            )}
            <div className="ai-transcript" ref={transcript} aria-live="polite">
              {!messages.length && (
                <p className="muted">
                  {conversationId ? 'Ask DHARA AI a question. AI-generated answers should be checked.' : 'Create a conversation to begin.'}
                </p>
              )}
              {messages.map((item) => (
                <article className={`ai-message ${item.role}`} key={item.id}>
                  <strong>{item.role === 'user' ? 'You' : 'DHARA AI'}</strong>
                  <p>{item.content}</p>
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
                placeholder={conversationId ? 'Write a message…' : 'Create a conversation first'}
                rows="3"
                maxLength="4000"
                disabled={!conversationId || !ai.noticeAccepted || ai.credential?.status !== 'valid'}
              />
              {generationController ? (
                <button
                  type="button"
                  className="ghost"
                  onClick={() => generationController.abort()}
                >
                  Stop generation
                </button>
              ) : (
                <button disabled={!conversationId || action.busy || !message.trim() || !ai.noticeAccepted || ai.credential?.status !== 'valid'}>
                  Send
                </button>
              )}
            </form>
            <p className="muted small">AI-generated; check important details. Usage today: {ai.usage.used}/{ai.usage.limit}</p>
          </section>
        </div>
      )}
    </>
  );
}
