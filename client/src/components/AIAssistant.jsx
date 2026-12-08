// DHARA AI as a floating button. Clicking it opens a full-screen, ChatGPT-style
// workspace on top of whatever page the person is on; closing it returns to that page.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useApi } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Analytics, MyPoints } from './AIPoints.jsx';
import AIChat from './AIChat.jsx';
import AIProviders from './AIProviders.jsx';
import { Loading } from './ui.jsx';
import './ai.css';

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

const AssistantContext = createContext({ open: () => {} });
export const useAssistant = () => useContext(AssistantContext);

function Workspace({ tab, setTab, close }) {
  const { user } = useAuth();
  const config = useApi('/ai/config', { live: false });
  const isReady = Boolean(config.data?.enabled && config.data.noticeAccepted && config.data.active);
  const tabs = [
    ['chat', 'Chat'],
    ['points', user.role === 'admin' ? 'Analytics' : 'My points'],
    ['setup', 'Setup'],
  ];

  return (
    <>
      <header className="ai-app-bar">
        <span className="ai-orb small" aria-hidden="true">AI</span>
        <strong className="ai-app-title">DHARA AI</strong>
        <div className="ai-app-tabs" role="tablist" aria-label="DHARA AI sections">
          {tabs.map(([id, label]) => (
            <button
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={tab === id ? 'quiet active' : 'quiet'}
              key={id}
              onClick={() => {
                setTab(id);
                config.reload(); // the setup may have changed
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <button type="button" className="quiet ai-close" onClick={close} aria-label="Close DHARA AI" title="Close (Esc)">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </header>
      <div className={tab === 'chat' ? 'ai-app-body chat' : 'ai-app-body'}>
        {tab === 'chat' &&
          (config.data ? (
            <AIChat config={config} help={HELP[user.role]} onSetup={() => setTab('setup')} />
          ) : (
            <Loading error={config.error} />
          ))}
        {tab === 'points' && (
          <div className="ai-app-page">
            <p className="muted">{HELP[user.role].text}</p>
            {user.role === 'admin' ? <Analytics ready={isReady} /> : <MyPoints />}
          </div>
        )}
        {tab === 'setup' && (
          <div className="ai-app-page">
            <AIProviders onReady={config.reload} />
          </div>
        )}
      </div>
    </>
  );
}

export function AssistantProvider({ children }) {
  const [isOpen, setOpen] = useState(false);
  const [tab, setTab] = useState('chat');
  const [started, setStarted] = useState(false); // once opened, it stays loaded so a chat is not lost
  const button = useRef(null);
  const panel = useRef(null);

  const open = useCallback((which = 'chat') => {
    setTab(which);
    setStarted(true);
    setOpen(true);
  }, []);
  const close = useCallback(() => setOpen(false), []);

  // While it is open: Esc closes it and the page behind does not scroll.
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape' && !event.defaultPrevented) close();
    };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('ai-open');
    panel.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('ai-open');
      // Give focus back to the button once it is visible again.
      setTimeout(() => button.current?.focus({ preventScroll: true }), 0);
    };
  }, [isOpen, close]);

  const value = useMemo(() => ({ open }), [open]);

  return (
    <AssistantContext.Provider value={value}>
      {children}
      <button type="button" ref={button} className="ai-fab" hidden={isOpen} onClick={() => open()} aria-label="Open DHARA AI" title="Ask DHARA AI">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
          <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z" />
        </svg>
        <span>AI</span>
      </button>
      {started && (
        <div className="ai-app" role="dialog" aria-modal="true" aria-label="DHARA AI" ref={panel} tabIndex={-1} hidden={!isOpen}>
          <Workspace tab={tab} setTab={setTab} close={close} />
        </div>
      )}
    </AssistantContext.Provider>
  );
}
