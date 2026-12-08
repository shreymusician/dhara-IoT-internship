// Cohort Admin: create, copy and cancel mentor invitation links.
import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { api, useApi } from '../api.js';
import { ErrorText, useAction, timeText } from './ui.jsx';

// These addresses only work on this computer, so a link made from them cannot be shared.
const LOCAL_ONLY = ['localhost', '127.0.0.1'].includes(window.location.hostname);

// Counts seconds down from the number the server gave us.
function useCountdown(seconds) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const end = Date.now() + seconds * 1000;
    const tick = () => setLeft(Math.max(0, Math.round((end - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [seconds]);
  return left;
}

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

function NewLink({ invite, onClose }) {
  const link = `${window.location.origin}/invite#${invite.token}`;
  const box = useRef(null);
  const [copied, setCopied] = useState(false);
  const [help, setHelp] = useState(false);
  const left = useCountdown(invite.secondsLeft);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      // Browsers block the modern way on plain http addresses, so use the older one.
      box.current.select();
      if (!document.execCommand('copy')) return setHelp(true);
    }
    setCopied(true);
  }

  return (
    <div className="notice invite" role="status">
      <p>
        <strong>New mentor link</strong>, closes in <strong>{clock(left)}</strong>
      </p>
      <input ref={box} readOnly value={link} aria-label="Invitation link" onFocus={(e) => e.target.select()} />
      <p className="small">
        Send it privately to one person. It works once, on the first device and browser that opens it. It is shown only
        now.
      </p>
      {LOCAL_ONLY && (
        <p className="error small">
          This address only works on this computer. Open the app with your network address, then create the link again.
        </p>
      )}
      {help && <p className="small">Copying is blocked here. Press and hold the link above to copy it.</p>}
      <div className="actions">
        <button type="button" onClick={copy} disabled={left === 0}>
          {copied ? <>Copied <Check size={15} className="ico" aria-hidden="true" /></> : 'Copy link'}
        </button>
        <button type="button" className="ghost" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  );
}

function OpenInvite({ invite, onCancel, busy }) {
  const left = useCountdown(invite.secondsLeft);
  if (left === 0) return null;
  return (
    <li>
      <div>
        <strong>{invite.opened ? 'Opened, form not sent yet' : 'Not opened yet'}</strong>
        <span className="muted">
          Created {timeText(invite.createdAt)} · closes in {clock(left)}
        </span>
      </div>
      <button type="button" className="danger" onClick={() => onCancel(invite)} disabled={busy}>
        Cancel link
      </button>
    </li>
  );
}

export default function InviteLinks() {
  const { data, error, reload } = useApi('/invites');
  const [created, setCreated] = useState(null);
  const action = useAction();

  function create() {
    action.run(async () => {
      setCreated(await api('/invites', { method: 'POST' }));
      reload();
    });
  }

  function cancel(invite) {
    action.run(async () => {
      await api(`/invites/${invite.id}`, { method: 'DELETE' });
      if (created?.id === invite.id) setCreated(null);
      reload();
    });
  }

  return (
    <section className="card">
      <h2>Invite a mentor</h2>
      <p className="muted">Create a secret link that is valid for 10 minutes. The person fills in their own details.</p>
      <div className="actions">
        <button type="button" onClick={create} disabled={action.busy}>
          + Generate invite link
        </button>
      </div>
      <ErrorText>{action.error || error}</ErrorText>
      {created && <NewLink key={created.id} invite={created} onClose={() => setCreated(null)} />}
      {data?.invites.length > 0 && (
        <ul className="list">
          {data.invites.map((invite) => (
            // The key includes the time left, so a refresh restarts the countdown correctly.
            <OpenInvite
              key={`${invite.id}-${invite.secondsLeft}`}
              invite={invite}
              onCancel={cancel}
              busy={action.busy}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
