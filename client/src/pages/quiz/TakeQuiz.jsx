// The monitored test. Leaving the page or app, and copy or paste, are violations.
// The server keeps the real timer, counts violations and marks the answers.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api.js';
import './quiz.css';

const SAVE_AFTER_MS = 800;
const WARNINGS = {
  left: 'You left the test.',
  copy: 'Copying is not allowed.',
  cut: 'Cutting is not allowed.',
  paste: 'Pasting is not allowed.',
};
const RETRY_MS = 3000;

// Violations not yet received by the server are kept on the device, so they are not
// lost when someone goes offline or closes the page.
const storageKey = (id) => `dhara-quiz-${id}`;
function readPending(id) {
  try {
    return JSON.parse(localStorage.getItem(storageKey(id))) ?? [];
  } catch {
    return [];
  }
}
function writePending(id, list) {
  try {
    if (list.length) localStorage.setItem(storageKey(id), JSON.stringify(list));
    else localStorage.removeItem(storageKey(id));
  } catch {
    // Storage can be switched off; the list in memory still works.
  }
}

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

// "attempt" is the running attempt from the server. "onState" receives every new state.
export default function TakeQuiz({ attempt, maxViolations, onState }) {
  const [answers, setAnswers] = useState(attempt.answers ?? {});
  const [received, setReceived] = useState(attempt.violations); // counted by the server
  const [unsent, setUnsent] = useState(() => readPending(attempt.id).length);
  const [warning, setWarning] = useState('');
  const [problem, setProblem] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  // The end time on this device's clock, worked out from the seconds the server gave.
  const [endsAt] = useState(() => Date.now() + attempt.secondsLeft * 1000);
  const [left, setLeft] = useState(attempt.secondsLeft);
  const latest = useRef(answers);
  const saveTimer = useRef(null);
  const { id } = attempt;
  const pending = useRef(null);
  pending.current ??= readPending(id);
  const flushing = useRef(null);
  const violations = Math.min(received + unsent, maxViolations);
  const locked = violations >= maxViolations;

  const send = useCallback(
    (path, extra = {}, method = 'POST') => {
      // A violation must reach the server even if the page is being closed. Browsers
      // only promise that for small messages, so very long answers are left out of it
      // (they have been saved already).
      const keepalive = path === 'violation';
      const answers = keepalive && JSON.stringify(latest.current).length > 15000 ? undefined : latest.current;
      return api(`/quiz/mine/${path}`, { method, body: { attempt: id, answers, ...extra }, keepalive });
    },
    [id],
  );

  // Sends waiting violations one by one. Only one run at a time.
  const flush = useCallback(() => {
    flushing.current ??= (async () => {
      try {
        while (pending.current.length) {
          const { type, at, key } = pending.current[0];
          const state = await send('violation', { type, key, ago: Date.now() - at });
          pending.current = pending.current.slice(1);
          writePending(id, pending.current);
          setUnsent(pending.current.length);
          if (state.current?.id === id) setReceived(state.current.violations);
          onState(state);
        }
        setProblem('');
      } catch (error) {
        setProblem(`${error.message} The violation will be sent when the connection returns.`);
      } finally {
        flushing.current = null;
      }
    })();
    return flushing.current;
  }, [id, send, onState]);

  useEffect(() => {
    flush();
    const timer = setInterval(() => pending.current.length && flush(), RETRY_MS);
    window.addEventListener('online', flush);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', flush);
    };
  }, [flush]);

  const submit = useCallback(async () => {
    clearTimeout(saveTimer.current);
    setSending(true);
    try {
      await flush();
      onState(await send('submit'));
    } catch (error) {
      setProblem(`${error.message} Trying again…`);
      setSending(false);
    }
  }, [send, flush, onState]);

  // The countdown. At zero the answers are sent, and sent again if that fails.
  useEffect(() => {
    let lastTry = 0;
    const tick = () => {
      const seconds = Math.max(0, Math.round((endsAt - Date.now()) / 1000));
      setLeft(seconds);
      if (seconds === 0 && Date.now() - lastTry > 3000) {
        lastTry = Date.now();
        submit();
      }
    };
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [endsAt, submit]);

  useEffect(() => {
    // One absence counts once, even though browsers report it in several ways.
    let away = false;

    function violation(type) {
      setWarning(WARNINGS[type]);
      const key = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      pending.current = [...pending.current, { type, at: Date.now(), key }];
      writePending(id, pending.current);
      setUnsent(pending.current.length);
      flush();
    }
    const leave = () => {
      if (away) return;
      away = true;
      violation('left');
    };
    // Back again. Some phones never say the window has focus again, so becoming
    // visible, or any tap or key press, counts as being back.
    const back = () => {
      away = false;
    };
    const visibility = () => (document.visibilityState === 'hidden' ? leave() : back());
    const clipboard = (event) => {
      event.preventDefault();
      violation(event.type);
    };
    const block = (event) => event.preventDefault();
    // Saving or printing the page is simply blocked.
    const keys = (event) => {
      if ((event.ctrlKey || event.metaKey) && ['p', 's'].includes(event.key.toLowerCase())) event.preventDefault();
    };
    const warnBeforeClosing = (event) => event.preventDefault();

    const onWindow = [['blur', leave], ['focus', back], ['pagehide', leave], ['beforeunload', warnBeforeClosing]];
    const onDocument = [
      ['visibilitychange', visibility],
      ['copy', clipboard],
      ['cut', clipboard],
      ['paste', clipboard],
      ['contextmenu', block],
      ['dragstart', block],
      ['drop', block],
      ['keydown', keys],
      ['keydown', back],
      ['pointerdown', back],
    ];
    onWindow.forEach(([name, listener]) => window.addEventListener(name, listener));
    onDocument.forEach(([name, listener]) => document.addEventListener(name, listener));
    return () => {
      onWindow.forEach(([name, listener]) => window.removeEventListener(name, listener));
      onDocument.forEach(([name, listener]) => document.removeEventListener(name, listener));
    };
  }, [id, flush]);

  // Answers are saved shortly after each change, so nothing is lost.
  function answer(position, value) {
    const next = { ...latest.current, [position]: value };
    latest.current = next;
    setAnswers(next);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      send('answers', {}, 'PUT')
        .then(() => setProblem(''))
        .catch((error) => setProblem(`Not saved yet: ${error.message}`));
    }, SAVE_AFTER_MS);
  }
  useEffect(() => () => clearTimeout(saveTimer.current), []);

  const answered = attempt.questions.filter((_, i) => {
    const value = answers[i];
    return typeof value === 'string' ? value.trim() : value?.length;
  }).length;

  return (
    <div className="quiz">
      <header className="quiz-bar">
        <strong>
          {attempt.title} · attempt {attempt.number}
        </strong>
        <span className={left <= 60 ? 'timer low' : 'timer'} role="timer" aria-label="Time left">
          {clock(left)}
        </span>
        <span className="quiz-progress">
          Answered {answered} of {attempt.questions.length}
        </span>
        <span className={violations ? 'badge overdue' : 'badge pending'}>
          Violations {violations}/{maxViolations}
        </span>
      </header>

      {warning && (
        <div className="quiz-warning" role="alert">
          <p>
            <strong>Violation recorded.</strong> {warning}
            {locked
              ? ' That was your last warning. The test is being submitted.'
              : violations >= maxViolations - 1 && ' One more and your test is submitted automatically.'}
          </p>
          {locked ? (
            <p className="muted">{problem || 'Please wait…'}</p>
          ) : (
            <button type="button" onClick={() => setWarning('')}>
              Continue the test
            </button>
          )}
        </div>
      )}

      <ol className="quiz-questions">
        {attempt.questions.map((q, i) => (
          <li key={i} className="card">
            <fieldset disabled={sending || locked}>
              <legend className="visually-hidden">Question {i + 1}</legend>
              <span className="topic">{q.category}</span>
              <p className="pre prompt">
                {i + 1}. {q.prompt}
              </p>
              <p className="muted small">
                {q.marks} {q.marks === 1 ? 'mark' : 'marks'}
                {q.type === 'multiple' && ' · choose every right answer'}
              </p>
              {q.type === 'text' ? (
                <textarea
                  rows={4}
                  maxLength={1000}
                  value={answers[i] ?? ''}
                  onChange={(e) => answer(i, e.target.value)}
                  aria-label={`Your answer to question ${i + 1}`}
                  autoComplete="off"
                />
              ) : (
                q.options.map((option, o) => {
                  const picked = answers[i] ?? [];
                  return (
                    <label className="choice" key={o}>
                      <input
                        type={q.type === 'single' ? 'radio' : 'checkbox'}
                        name={`q${i}`}
                        checked={picked.includes(o)}
                        onChange={() =>
                          answer(
                            i,
                            q.type === 'single' ? [o] : picked.includes(o) ? picked.filter((x) => x !== o) : [...picked, o],
                          )
                        }
                      />
                      <span>{option}</span>
                    </label>
                  );
                })
              )}
            </fieldset>
          </li>
        ))}
      </ol>

      <div className="card quiz-submit">
        {problem && (
          <p className="error" role="alert">
            {problem}
          </p>
        )}
        <p>
          Answered {answered} of {attempt.questions.length}
        </p>
        {/* Our own question box: the browser's pop-up could look like leaving the test. */}
        {confirming ? (
          <div className="actions">
            <button type="button" className="btn-approve" onClick={submit} disabled={sending}>
              {sending ? 'Submitting…' : 'Yes, submit now'}
            </button>
            <button type="button" className="ghost" onClick={() => setConfirming(false)} disabled={sending}>
              Keep working
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} disabled={sending}>
            Submit test
          </button>
        )}
      </div>
    </div>
  );
}
