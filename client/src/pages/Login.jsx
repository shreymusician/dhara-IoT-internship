import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import AuthCard from '../components/AuthCard.jsx';
import { ErrorText, formValues, useAction } from '../components/ui.jsx';

export default function Login() {
  const { login } = useAuth();
  const { busy, error, run } = useAction();

  function submit(event) {
    event.preventDefault();
    const { email, password } = formValues(event.currentTarget);
    run(() => login(email, password));
  }

  return (
    <AuthCard title="Welcome back" onSubmit={submit}>
      <p className="muted">IoT and Embedded Systems Internship</p>
      <label>
        Email
        <input type="email" name="email" autoComplete="username" required />
      </label>
      <label>
        Password
        <input type="password" name="password" autoComplete="current-password" required />
      </label>
      <ErrorText>{error}</ErrorText>
      <button disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
      <p>
        New here? <Link to="/signup">Join as an intern</Link>
      </p>
      <p className="muted small">Forgot your password? Ask your mentor to reset it.</p>
    </AuthCard>
  );
}
