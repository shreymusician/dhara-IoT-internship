// What someone sees after logging in when they do not have access (yet):
// waiting for approval, not approved, or deactivated.
import ThemeSwitch from '../components/ThemeSwitch.jsx';
import { useCallback, useState } from 'react';
import { api, useApi } from '../api.js';
import { useAuth } from '../auth.jsx';
import Avatar from '../components/Avatar.jsx';
import { dateText, timeText } from '../components/ui.jsx';
import QuizIntro from './quiz/QuizIntro.jsx';
import TakeQuiz from './quiz/TakeQuiz.jsx';
import './AccountStatus.css';

const STATUS = {
  pending: {
    badge: 'submitted',
    label: 'Waiting for approval',
    title: 'Your application is under review',
    text: 'This page updates by itself whenever there is news.',
  },
  rejected: {
    badge: 'overdue',
    label: 'Not approved',
    title: 'Your application was not approved',
    text: 'Thank you for applying. Please contact DHARA if you have a question about this decision.',
  },
  deactivated: {
    badge: 'pending',
    label: 'Deactivated',
    title: 'Your account is deactivated',
    text: 'You cannot open the internship pages right now. Please contact your mentor.',
  },
};

// The journey shown to applicants who are waiting.
const STEPS = ['Request sent', 'Dhara Quiz', 'Mentor review', 'Officially an intern'];

// What the status page says at each point of the journey.
function stage(quiz) {
  if (!quiz?.sent) {
    return { step: 1, badge: 'Waiting for the quiz', title: 'Your request has been sent', text: 'Your mentor will send you the Dhara Quiz. It appears here by itself.' };
  }
  if (quiz.attemptsUsed === 0) {
    return { step: 1, badge: 'Quiz ready', title: 'Your Dhara Quiz is ready', text: 'Read the instructions below and start whenever you like.' };
  }
  if (quiz.history?.length) {
    const passed = quiz.passed ? 'You reached the pass mark.' : `Best score so far: ${quiz.best.score}/${quiz.best.total} (${quiz.best.percent}%).`;
    return { step: 2, badge: 'Mentor review', title: 'Your application is under review', text: `${passed} A mentor will check your result and application. This page updates by itself.` };
  }
  return { step: 1, badge: 'Quiz ready', title: 'Your Dhara Quiz is ready', text: 'Your attempt has not been finished yet. Start again from the instructions below.' };
}

export default function AccountStatus() {
  const { user } = useAuth();
  // Only applicants who are waiting have a quiz.
  return user.status === 'pending' ? <Applicant /> : <StatusPage />;
}

function Applicant() {
  const { data, error, reload } = useApi('/quiz/mine');
  // The newest state sent back by the test itself, so the screen changes at once.
  const [mine, setMine] = useState(null);
  const [from, setFrom] = useState(null);
  if (data !== from) {
    setFrom(data);
    setMine(data);
  }
  const quiz = mine;
  const update = useCallback(
    (state) => {
      setMine(state);
      if (!state.current) reload();
    },
    [reload],
  );

  if (quiz?.current) {
    return <TakeQuiz key={quiz.current.id} attempt={quiz.current} maxViolations={quiz.maxViolations} onState={update} />;
  }
  return <StatusPage quiz={quiz} quizError={error} onQuiz={update} onCheck={reload} />;
}

function StatusPage({ quiz, quizError, onQuiz, onCheck }) {
  const { user, setUser, logout } = useAuth();
  const [checked, setChecked] = useState('');
  const waiting = user.status === 'pending';

  // Ask the server again. If the mentor has approved, the app opens by itself.
  const check = useCallback(async () => {
    onCheck?.(); // also ask whether the quiz has arrived
    try {
      const data = await api('/auth/me');
      setUser(data.user);
      setChecked(`Last checked at ${timeText(new Date())}`);
    } catch (error) {
      if (error.status === 401) setUser(null);
      else setChecked(error.message);
    }
  }, [setUser, onCheck]);

  const now = waiting ? stage(quiz) : null;
  const info = now ? { ...STATUS.pending, label: now.badge, title: now.title, text: now.text } : STATUS[user.status];
  const appliedOn = dateText(user.createdAt);

  return (
    <div className="center">
      <main className="status-card">
        <img className="status-logo" src="/logo.png" alt="DHARA" />

        <div className="status-profile">
          <Avatar person={user} />
          <div className="status-who">
            <strong>{user.name}</strong>
            <span>{user.email}</span>
            <span>Applied on {appliedOn}</span>
          </div>
        </div>

        <div className="status-summary">
          <span className={`badge ${info.badge}`} role="status">
            {info.label}
          </span>
          <h1>{info.title}</h1>
          <p>{info.text}</p>
        </div>

        {waiting && (
          <ol className="journey">
            {STEPS.map((label, i) => {
              const state = i < now.step ? 'done' : i === now.step ? 'current' : '';
              return (
                <li className={state} key={label} aria-current={state === 'current' ? 'step' : undefined}>
                  {label}
                </li>
              );
            })}
          </ol>
        )}

        {waiting && quizError && <p className="error">{quizError}</p>}
        {waiting && quiz?.sent && <QuizIntro quiz={quiz} onState={onQuiz} />}

        <div className="status-theme">
          <ThemeSwitch />
        </div>
        <div className="status-actions">
          {waiting && (
            <button type="button" className="ghost" onClick={check}>
              Check status now
            </button>
          )}
          <button type="button" className="ghost" onClick={logout}>
            Log out
          </button>
          {waiting && checked && <p className="status-note">{checked}</p>}
        </div>
      </main>
    </div>
  );
}
