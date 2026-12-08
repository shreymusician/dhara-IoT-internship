// Everyone's notification list: posts from staff plus personal alerts, newest first.
// Staff can also post to everyone. Each device can turn sound and push on or off.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, useApi } from '../api.js';
import { useAuth } from '../auth.jsx';
import { disablePush, enablePush, pushState } from '../push.js';
import { isStaff } from '../roles.js';
import { playChime, setSound, soundOn } from '../sound.js';
import Sender from '../components/Sender.jsx';
import { ErrorText, Loading, PageHead, dateTimeText, formValues, useAction } from '../components/ui.jsx';

const PUSH_TEXT = {
  on: 'Push is on for this device. You will be alerted even when the app is closed.',
  off: 'Get an alert on this device even when the app is closed.',
  blocked: 'Notifications are blocked for this site. Allow them in your browser settings to use push.',
  unsupported: 'Push needs a secure (https) address and a browser that supports it. Sound and the list still work.',
};

// Sound and push switches for this device only.
function DeviceSettings() {
  const [sound, setSoundState] = useState(soundOn());
  const [push, setPush] = useState('off');
  const action = useAction();

  useEffect(() => {
    pushState().then(setPush);
  }, []);

  const togglePush = () =>
    action.run(async () => {
      if (push === 'on') await disablePush();
      else await enablePush();
      setPush(await pushState());
    });

  return (
    <section className="card device-settings">
      <h2>On this device</h2>
      <label className="check">
        <input
          type="checkbox"
          checked={sound}
          onChange={(event) => {
            setSound(event.target.checked);
            setSoundState(event.target.checked);
            if (event.target.checked) playChime();
          }}
        />
        Play a sound when something new arrives
      </label>
      <p className="muted small">{PUSH_TEXT[push]}</p>
      {(push === 'on' || push === 'off') && (
        <div className="actions">
          <button type="button" className={push === 'on' ? 'ghost' : 'btn-info'} onClick={togglePush} disabled={action.busy}>
            {push === 'on' ? 'Turn off push' : 'Turn on push'}
          </button>
        </div>
      )}
      <ErrorText>{action.error}</ErrorText>
    </section>
  );
}

export default function Notifications() {
  const { user } = useAuth();
  const { data, error, reload } = useApi('/notifications');
  const action = useAction();
  const [adding, setAdding] = useState(false);

  // Once the new items have been on the screen for a moment, they count as read.
  const unread = data?.unread ?? 0;
  useEffect(() => {
    if (!unread) return undefined;
    const timer = setTimeout(() => api('/notifications/read', { method: 'POST' }).catch(() => {}), 2500);
    return () => clearTimeout(timer);
  }, [unread]);

  function post(event) {
    event.preventDefault();
    const form = event.currentTarget;
    action.run(async () => {
      await api('/announcements', { method: 'POST', body: formValues(form) });
      form.reset();
      setAdding(false);
      reload();
    });
  }

  function remove(item) {
    if (!window.confirm(`Delete the announcement "${item.title}"?`)) return;
    action.run(async () => {
      await api(`/announcements/${item.id}`, { method: 'DELETE' });
      reload();
    });
  }

  if (!data) return <Loading error={error} />;

  return (
    <>
      <PageHead title="Notifications" text="New posts, assignments and reviews, newest first.">
        {isStaff(user) && !adding && <button className="btn-add" onClick={() => setAdding(true)}>New announcement</button>}
      </PageHead>
      {adding && (
        <form className="card form" onSubmit={post}>
          <label>
            Title
            <input name="title" maxLength={150} required />
          </label>
          <label>
            Message
            <textarea name="message" rows={4} maxLength={3000} required />
          </label>
          <div className="actions">
            <button className="btn-send" disabled={action.busy}>Post to everyone</button>
            <button type="button" className="ghost" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      <ErrorText>{action.error}</ErrorText>
      {data.items.length === 0 && <p className="muted">Nothing yet. New alerts will appear here.</p>}
      {data.items.map((item) => (
        <article className={`card entry entry-${item.kind}${item.unread ? ' unread' : ''}`} key={`${item.kind}-${item.id}`}>
          <h2>
            {item.title}
            {item.unread && <span className="badge new">New</span>}
          </h2>
          <p className="sender-line">
            {item.sender || item.kind === 'post' ? (
              <Sender person={item.sender} prefix={item.kind === 'post' ? 'Announcement from' : 'From'} when={dateTimeText(item.createdAt)} />
            ) : (
              <span className="muted small">Alert · {dateTimeText(item.createdAt)}</span>
            )}
          </p>
          {item.message && <p className="pre">{item.message}</p>}
          <div className="actions">
            {item.link && <Link to={item.link}>Open</Link>}
            {item.canDelete && (
              <button className="danger quiet" onClick={() => remove(item)} disabled={action.busy}>
                Delete
              </button>
            )}
          </div>
        </article>
      ))}
      <DeviceSettings />
    </>
  );
}
