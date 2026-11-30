// What someone sees after logging in when they do not have access (yet):
// waiting for approval, not approved, or deactivated.
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Avatar from '../components/Avatar.jsx';

const STATUS = {
  pending: {
    badge: 'submitted',
    label: 'Waiting for approval',
    title: 'Your application is under review',
    text: 'A mentor will check your application. This page updates by itself as soon as there is a decision.',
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
const STEPS = [
  ['done', 'Application sent'],
  ['current', 'Mentor review'],
  ['', 'Start your internship'],
];

export default function AccountStatus() {
  const { user, setUser, logout } = useAuth();
  const [checked, setChecked] = useState('');
  const info = STATUS[user.status];

  // Ask the server again. If the mentor has approved, the app opens by itself.
  const check = useCallback(async () => {
    try {
      const data = await api('/auth/me');
      setUser(data.user);
      setChecked(`Last checked at ${new Date().toLocaleTimeString('en-IN')}`);
    } catch (error) {
      if (error.status === 401) setUser(null);
      else setChecked(error.message);
    }
  }, [setUser]);

  useEffect(() => {
    const refresh = () => document.visibilityState === 'visible' && check();
    const timer = setInterval(refresh, 10000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [check]);

  return (
    <div className="center">
      <main className="card form auth">
        <img className="status-logo" src="/logo.png" alt="DHARA" />
        <div className="status-person">
          <Avatar person={user} large />
          <strong>{user.name}</strong>
          <span className="muted small">{user.email}</span>
        </div>
        <span className={`badge ${info.badge} status-badge`} role="status">
          {info.label}
        </span>
        <h1>{info.title}</h1>
        <p>{info.text}</p>
        {user.status === 'pending' && (
          <ol className="journey">
            {STEPS.map(([state, label]) => (
              <li className={state} key={label} aria-current={state === 'current' ? 'step' : undefined}>
                {label}
              </li>
            ))}
          </ol>
        )}
        <p className="muted small">Applied on {new Date(user.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</p>
        {user.status === 'pending' && (
          <>
            <button type="button" onClick={check}>
              Check status now
            </button>
            {checked && <p className="muted small">{checked}</p>}
          </>
        )}
        <button type="button" className="ghost" onClick={logout}>
          Log out
        </button>
      </main>
    </div>
  );
}
