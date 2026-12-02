// Permanent removal of an intern, for the Cohort Admin and mentors. Two checks:
// first type the intern's email, then enter your own password. The server checks both.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import PasswordField from './PasswordField.jsx';
import { ErrorText, formValues, useAction } from './ui.jsx';

export default function DeleteIntern({ intern }) {
  // 0: closed, 1: say which intern, 2: prove it is you
  const [step, setStep] = useState(0);
  const [typed, setTyped] = useState('');
  const action = useAction();
  const navigate = useNavigate();
  const matches = typed.trim().toLowerCase() === intern.email.toLowerCase();

  function close() {
    setStep(0);
    setTyped('');
  }

  function submit(event) {
    event.preventDefault();
    if (!matches) return;
    if (step === 1) return setStep(2);
    const { password } = formValues(event.currentTarget);
    action.run(async () => {
      await api(`/interns/${intern.id}`, { method: 'DELETE', body: { confirmEmail: typed, password } });
      navigate('/interns', { replace: true, state: { removed: intern.name } });
    });
  }

  return (
    <section className="card danger-zone">
      <h2>Delete permanently</h2>
      <p>
        This removes {intern.name} and their sign-up details, photo, submitted work, attendance, quiz attempts, login
        history and AI chats. <strong>It cannot be undone.</strong> To pause access for a while, deactivate them
        instead.
      </p>
      <p className="muted small">The Cohort Admin can see their name, your name and the date for one year.</p>
      {step === 0 ? (
        <div className="actions">
          <button type="button" className="danger" onClick={() => setStep(1)}>
            Delete permanently…
          </button>
        </div>
      ) : (
        <form className="form" onSubmit={submit}>
          {step === 1 ? (
            <label key="email">
              <span>
                Check 1 of 2: type the intern’s email, <strong className="wrap">{intern.email}</strong>
              </span>
              <input
                type="email"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoComplete="off"
                autoCapitalize="none"
                autoFocus
              />
            </label>
          ) : (
            <PasswordField
              key="password"
              label="Check 2 of 2: enter your own password"
              name="password"
              autoComplete="current-password"
              autoFocus
            />
          )}
          <ErrorText>{action.error}</ErrorText>
          <div className="actions">
            {step === 1 ? (
              // "key" keeps this click from also pressing the button of the next step.
              <button key="next" className="danger" disabled={!matches}>
                Continue
              </button>
            ) : (
              <button key="delete" className="destroy" disabled={action.busy}>
                {action.busy ? 'Deleting…' : `Delete ${intern.name} forever`}
              </button>
            )}
            <button type="button" className="ghost" onClick={close} disabled={action.busy}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
