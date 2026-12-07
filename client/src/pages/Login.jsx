import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import AuthCard from '../components/AuthCard.jsx';
import PasswordField from '../components/PasswordField.jsx';
import { useHumanCheck } from '../components/HumanCheck.jsx';
import { ErrorText, formValues, useAction } from '../components/ui.jsx';

export default function Login() {
  const { login } = useAuth();
  const { busy, error, run } = useAction();
  const human = useHumanCheck();

  function submit(event) {
    event.preventDefault();
    const { email, password, rememberMe } = formValues(event.currentTarget);
    run(async () => {
      human.check();
      try {
        await login(email, password, rememberMe === 'on', human.token);
      } catch (e) {
        human.reset(); // a check can be used only once
        throw e;
      }
    });
  }

  return (
    <AuthCard title="Welcome back" onSubmit={submit}>
      <p className="muted">IoT and Embedded Systems Internship</p>
      <label>
        Email
        <input type="email" name="email" autoComplete="username" required />
      </label>
      <PasswordField label="Password" name="password" autoComplete="current-password" />
      <label className="check remember">
        <input type="checkbox" name="rememberMe" />
        <span>Remember me <span className="muted small">(stay signed in for 30 days)</span></span>
      </label>
      {human.box}
      <ErrorText>{error}</ErrorText>
      <button disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
      <p>
        New here? <Link to="/signup">Apply Now</Link>
      </p>
      <p className="muted small">Only you can change your password, under My account. Keep it safe.</p>
    </AuthCard>
  );
}
