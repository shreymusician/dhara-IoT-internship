import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import AuthCard from '../components/AuthCard.jsx';
import { ErrorText, formValues, useAction } from '../components/ui.jsx';

export default function Signup() {
  const { busy, error, run } = useAction();
  const [sent, setSent] = useState(false);

  function submit(event) {
    event.preventDefault();
    const { repeat, ...body } = formValues(event.currentTarget);
    run(async () => {
      if (body.password !== repeat) throw new Error('The two passwords do not match.');
      await api('/auth/signup', { method: 'POST', body });
      setSent(true);
    });
  }

  if (sent) {
    return (
      <AuthCard title="Request sent 🎉">
        <p>Your mentor will review it. Once approved, log in with your email and password.</p>
        <p className="muted small">If you already have an account with this email, simply log in.</p>
        <Link to="/login" className="button">
          Go to log in
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Join the internship" onSubmit={submit}>
      <label>
        Full name
        <input name="name" autoComplete="name" maxLength={100} required />
      </label>
      <label>
        Email
        <input type="email" name="email" autoComplete="email" required />
      </label>
      <label>
        College
        <input name="college" autoComplete="organization" maxLength={120} required />
      </label>
      <label>
        Batch (optional)
        <input name="batch" maxLength={120} />
      </label>
      <label>
        Password (at least 10 characters)
        <input type="password" name="password" autoComplete="new-password" minLength={10} required />
      </label>
      <label>
        Repeat password
        <input type="password" name="repeat" autoComplete="new-password" minLength={10} required />
      </label>
      <p className="muted small">Your details are used to run this internship and are visible to your mentors.</p>
      <ErrorText>{error}</ErrorText>
      <button disabled={busy}>{busy ? 'Sending…' : 'Create account'}</button>
      <p>
        Already joined? <Link to="/login">Log in</Link>
      </p>
    </AuthCard>
  );
}
