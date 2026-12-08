// DHARA AI as a floating button. Clicking it opens a full-screen, ChatGPT-style
// workspace on top of whatever page the person is on; closing it returns to that page.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useApi } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Analytics, MyPoints } from './AIPoints.jsx';
import AIChat from './AIChat.jsx';
import AIProviders from './AIProviders.jsx';
import { Loading } from './ui.jsx';
import '@fontsource/plus-jakarta-sans/latin-400.css';
import '@fontsource/plus-jakarta-sans/latin-500.css';
import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-700.css';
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


// Where the person left the floating button. Kept as a share of the free space, so it
// stays in a sensible place when the window changes size (phone turned sideways, etc.).
const SPOT_KEY = 'dhara-ai-button';
const EDGE = 8;
const readSpot = () => {
  try {
    const spot = JSON.parse(localStorage.getItem(SPOT_KEY));
    return Number.isFinite(spot?.fx) && Number.isFinite(spot?.fy) ? spot : null;
  } catch {
    return null;
  }
};
const clamp = (value, low, high) => Math.min(Math.max(value, low), Math.max(low, high));

function putButton(button, x, y) {
  const wide = document.documentElement.clientWidth;
  const high = document.documentElement.clientHeight;
  const left = clamp(x, EDGE, wide - button.offsetWidth - EDGE);
  const top = clamp(y, EDGE, high - button.offsetHeight - EDGE);
  Object.assign(button.style, { left: `${left}px`, top: `${top}px`, right: 'auto', bottom: 'auto' });
  return { left, top, wide, high };
}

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
        <img className="ai-app-logo" src="/dhara-ai.webp" alt="" width="34" height="34" />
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
  const grab = useRef(null);
  const justDragged = useRef(false);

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


  // Put the button back where it was left, and keep it on the screen.
  const settle = useCallback(() => {
    const node = button.current;
    const spot = readSpot();
    if (!node || !spot || !node.offsetWidth) return;
    const wide = document.documentElement.clientWidth - node.offsetWidth - EDGE * 2;
    const high = document.documentElement.clientHeight - node.offsetHeight - EDGE * 2;
    putButton(node, EDGE + spot.fx * wide, EDGE + spot.fy * high);
  }, []);
  useEffect(() => {
    settle();
    window.addEventListener('resize', settle);
    return () => window.removeEventListener('resize', settle);
  }, [settle, isOpen]);

  // Drag it with a finger or mouse: move a little, or press and hold, then move.
  function onDown(event) {
    if (event.button !== 0) return;
    const node = button.current;
    const box = node.getBoundingClientRect();
    try {
      node.setPointerCapture(event.pointerId); // keeps the drag going if the finger slips off
    } catch {
      /* some devices refuse; dragging still works while the pointer is over the button */
    }
    const state = { x: event.clientX, y: event.clientY, dx: event.clientX - box.left, dy: event.clientY - box.top, held: false, moved: false };
    state.timer = setTimeout(() => {
      state.held = true;
      node.classList.add('held');
    }, 220);
    grab.current = state;
  }
  function onMove(event) {
    const state = grab.current;
    if (!state) return;
    if (!state.moved && Math.hypot(event.clientX - state.x, event.clientY - state.y) > (state.held ? 2 : 8)) {
      state.moved = true;
      clearTimeout(state.timer);
      button.current.classList.add('held', 'dragging');
    }
    if (state.moved) putButton(button.current, event.clientX - state.dx, event.clientY - state.dy);
  }
  function onUp() {
    const state = grab.current;
    if (!state) return;
    grab.current = null;
    clearTimeout(state.timer);
    const node = button.current;
    node.classList.remove('held', 'dragging');
    if (!state.moved) return;
    justDragged.current = true; // the click that follows a drag must not open the chat
    const box = node.getBoundingClientRect();
    const wide = document.documentElement.clientWidth - node.offsetWidth - EDGE * 2;
    const high = document.documentElement.clientHeight - node.offsetHeight - EDGE * 2;
    try {
      localStorage.setItem(SPOT_KEY, JSON.stringify({ fx: clamp((box.left - EDGE) / wide, 0, 1), fy: clamp((box.top - EDGE) / high, 0, 1) }));
    } catch {
      /* the spot is simply not remembered */
    }
  }
  function onClick() {
    if (justDragged.current) {
      justDragged.current = false;
      return;
    }
    open();
  }

  const value = useMemo(() => ({ open }), [open]);

  return (
    <AssistantContext.Provider value={value}>
      {children}
      <button
        type="button"
        ref={button}
        className="quiet ai-fab"
        hidden={isOpen}
        onClick={onClick}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onContextMenu={(event) => event.preventDefault()}
        aria-label="Open DHARA AI"
        title="Ask DHARA AI (drag to move)"
      >
        <img src="/dhara-ai.webp" alt="" width="72" height="72" draggable="false" />
      </button>
      {started && (
        <div className="ai-app" role="dialog" aria-modal="true" aria-label="DHARA AI" ref={panel} tabIndex={-1} hidden={!isOpen}>
          <Workspace tab={tab} setTab={setTab} close={close} />
        </div>
      )}
    </AssistantContext.Provider>
  );
}
