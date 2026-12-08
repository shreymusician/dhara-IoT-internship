// Where an intern lands after clicking the check-in link shared in the meeting chat.
// They confirm who they are, rate the meeting, and their attendance is marked.
// Works for anyone with the link: it does not log anyone in.
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CheckCircle2, Clock } from 'lucide-react';
import { api, useApi } from '../api.js';
import AuthCard from '../components/AuthCard.jsx';
import { useHumanCheck } from '../components/HumanCheck.jsx';
import PasswordField from '../components/PasswordField.jsx';
import { StarPicker } from '../components/Stars.jsx';
import { ErrorText, Loading, dueText, formValues, useAction } from '../components/ui.jsx';

// Minutes and seconds left until a moment, counting down each second.
function useCountdown(until) {
  const [left, setLeft] = useState(() => (until ? Math.max(0, new Date(until) - Date.now()) : 0));
  useEffect(() => {
    if (!until) return undefined;
    const tick = () => setLeft(Math.max(0, new Date(until) - Date.now()));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [until]);
  const total = Math.ceil(left / 1000);
  return { ended: left === 0, text: `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}` };
}

export default function CheckIn() {
  const token = useLocation().pathname.split('/')[2] ?? '';
  const meeting = useApi(`/checkin/${encodeURIComponent(token)}`, { live: false });
  const [rating, setRating] = useState(0);
  const [done, setDone] = useState(null);
  const human = useHumanCheck();
  const { busy, error, run } = useAction();
  const timer = useCountdown(meeting.data?.expiresAt);

  function submit(event) {
    event.preventDefault();
    const { email, password, feedback } = formValues(event.currentTarget);
    run(async () => {
      if (!rating) throw new Error('Please rate the meeting with the stars first.');
      human.check();
      try {
        setDone(await api(`/checkin/${encodeURIComponent(token)}`, { method: 'POST', body: { email, password, rating, feedback, humanToken: human.token } }));
      } catch (e) {
        human.reset(); // a check can be used only once
        throw e;
      }
    });
  }

  if (!meeting.data) {
    return (
      <AuthCard title="Meeting check-in" compact>
        <Loading error={meeting.error} />
        <Link to="/">Go to DHARA</Link>
      </AuthCard>
    );
  }

  if (done) {
    return (
      <AuthCard title="You are checked in" compact>
        <p className="checkin-done">
          <CheckCircle2 size={44} aria-hidden="true" />
        </p>
        <p>
          Thanks, {done.name.split(' ')[0]}! You are marked <strong>present</strong> for <strong>{done.title}</strong>, and your feedback was sent to the mentors.
        </p>
        <Link to="/">Go to DHARA</Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Meeting check-in" onSubmit={submit} compact>
      <p>
        <strong>{meeting.data.title}</strong>
        <br />
        <span className="muted small">{dueText(meeting.data.date)}</span>
      </p>
      <p className="small checkin-timer" role="timer">
        <Clock size={16} className="ico" aria-hidden="true" />{' '}
        {timer.ended ? 'This link has expired. Ask your mentor for a new one.' : `This link works for ${timer.text} more.`}
      </p>
      <label>
        Email
        <input type="email" name="email" autoComplete="username" required />
      </label>
      <PasswordField label="Password" name="password" autoComplete="current-password" />
      <StarPicker value={rating} onChange={setRating} label="How was the meeting?" />
      <label>
        <span>
          Feedback <span className="optional">(optional)</span>
        </span>
        <textarea name="feedback" rows={3} maxLength={1000} placeholder="What went well? What could be better?" />
      </label>
      {human.box}
      <ErrorText>{error}</ErrorText>
      <button disabled={busy || timer.ended}>{busy ? 'Checking in…' : 'Check in'}</button>
      <p className="muted small">Use the same email and password you log in to DHARA with. Nothing is saved on this device.</p>
    </AuthCard>
  );
}
