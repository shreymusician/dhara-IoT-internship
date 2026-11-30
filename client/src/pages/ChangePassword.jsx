import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorText, formValues, useAction } from '../components/ui.jsx';

// "forced" is true when someone logs in with a temporary password.
export default function ChangePassword({ forced = false }) {
  const { setUser, logout } = useAuth();
  const { busy, error, run } = useAction();
  const [saved, setSaved] = useState(false);

  function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const { currentPassword, newPassword, repeat } = formValues(form);
    setSaved(false);
    run(async () => {
      if (newPassword !== repeat) throw new Error('The two new passwords do not match.');
      const data = await api('/auth/password', { method: 'POST', body: { currentPassword, newPassword } });
      form.reset();
      setSaved(true);
      setUser(data.user);
    });
  }

  return (
    <div className={forced ? 'center' : ''}>
      <form className="card form auth" onSubmit={submit}>
        {forced && <img src="/logo.png" alt="DHARA" />}
        <h1>{forced ? 'Set your own password' : 'Change password'}</h1>
        {forced && <p className="muted">Welcome! Please replace the temporary password before you continue.</p>}
        <label>
          {forced ? 'Temporary password' : 'Current password'}
          <input type="password" name="currentPassword" autoComplete="current-password" required />
        </label>
        <label>
          New password (at least 10 characters)
          <input type="password" name="newPassword" autoComplete="new-password" minLength={10} required />
        </label>
        <label>
          Repeat new password
          <input type="password" name="repeat" autoComplete="new-password" minLength={10} required />
        </label>
        <ErrorText>{error}</ErrorText>
        {saved && <p className="success">Password changed.</p>}
        <button disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
        {forced && (
          <button type="button" className="ghost" onClick={logout}>
            Log out
          </button>
        )}
      </form>
    </div>
  );
}
