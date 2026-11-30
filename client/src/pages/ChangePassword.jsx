import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import PasswordField from '../components/PasswordField.jsx';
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
      {/* On the account page it is as wide as the details card above it */}
      <form className={`card form auth${forced ? '' : ' wide'}`} onSubmit={submit}>
        {forced && <img src="/logo.png" alt="DHARA" />}
        <h1>{forced ? 'Set your own password' : 'Change password'}</h1>
        {forced && <p className="muted">Welcome! Please replace the temporary password before you continue.</p>}
        <PasswordField
          label={forced ? 'Temporary password' : 'Current password'}
          name="currentPassword"
          autoComplete="current-password"
        />
        <PasswordField
          label="New password (at least 10 characters)"
          name="newPassword"
          autoComplete="new-password"
          minLength={10}
        />
        <PasswordField label="Repeat new password" name="repeat" autoComplete="new-password" minLength={10} />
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
