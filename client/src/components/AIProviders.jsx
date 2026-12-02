// Each person connects their own AI keys here. DHARA AI then picks the best model
// by itself and switches to the next one if it fails.
import { useState } from 'react';
import { api, useApi } from '../api.js';
import { ErrorText, Loading, useAction } from './ui.jsx';

const KEY_PAGES = {
  openai: 'https://platform.openai.com/api-keys',
  gemini: 'https://aistudio.google.com/apikey',
  openrouter: 'https://openrouter.ai/settings/keys',
  groq: 'https://console.groq.com/keys',
  nvidia: 'https://build.nvidia.com/settings/api-keys',
  cloudflare: 'https://dash.cloudflare.com/profile/api-tokens',
};

const STATUS = {
  untested: 'not tested yet',
  valid: 'working',
  invalid: 'rejected by the provider',
  unavailable: 'could not be checked (it may be out of quota)',
};

function Providers({ ai, reload, onReady }) {
  const [providerId, setProviderId] = useState(ai.active?.provider ?? ai.providers[0].id);
  const [secret, setSecret] = useState('');
  const [accountId, setAccountId] = useState('');
  // "" means automatic; otherwise "provider|model".
  const [first, setFirst] = useState(ai.pinned ? `${ai.pinned.provider}|${ai.pinned.model}` : '');
  const [accepted, setAccepted] = useState(ai.noticeAccepted);
  const [done, setDone] = useState('');
  const action = useAction();

  const provider = ai.providers.find((p) => p.id === providerId);
  const credential = provider.credential;
  const connected = ai.providers.filter((p) => p.credential?.status !== 'invalid' && p.credential?.models.length);
  const known = connected.some((p) => p.credential.models.some((m) => `${p.id}|${m}` === first));
  const chosen = known ? first : '';
  const path = `/ai/credentials/${providerId}`;

  // Runs one step, then shows the newest state whether it worked or not.
  const step = (task) => {
    setDone('');
    action.run(async () => {
      try {
        await task();
      } finally {
        reload();
      }
    });
  };

  const test = async () => {
    await api(`${path}/test`, { method: 'POST' });
    setDone(ai.noticeAccepted ? 'The key works and has joined the list below.' : 'The key works. Now turn on DHARA AI below.');
  };

  function save(event) {
    event.preventDefault();
    step(async () => {
      await api(path, { method: 'PUT', body: { secret, accountId: accountId.trim() || undefined } });
      setSecret('');
      if (ai.enabled) await test();
      else setDone('Saved. It can be tested once DHARA AI is switched on.');
    });
  }

  function use(event) {
    event.preventDefault();
    const [chosenProvider, ...rest] = chosen.split('|');
    step(async () => {
      await api('/ai/preferences', {
        method: 'PUT',
        body: {
          provider: chosenProvider || undefined,
          model: rest.join('|') || undefined,
          noticeVersion: ai.noticeVersion,
          accepted,
        },
      });
      setDone('Ready! DHARA AI is set up.');
      onReady?.();
    });
  }

  return (
    <section className="card form auth wide ai-providers">
      <h2>Your AI keys</h2>
      <p className="muted">
        Add a key from one company or several. More keys mean more backups. Keys are stored encrypted and never shown
        again. Each company's limits and charges apply.
      </p>
      {!ai.enabled && <p className="notice">DHARA AI is currently switched off on this server.</p>}
      <form className="form" onSubmit={save}>
        <label>
          AI company
          <select
            value={providerId}
            onChange={(e) => {
              setProviderId(e.target.value);
              setSecret('');
              setAccountId('');
              setDone('');
            }}
          >
            {ai.providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.credential ? ' (key saved)' : ''}
              </option>
            ))}
          </select>
        </label>
        <label>
          {credential ? 'New API key (replaces the saved one)' : 'API key'}
          <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} maxLength={512} autoComplete="off" />
        </label>
        {provider.needsAccountId && (
          <label>
            Cloudflare account ID
            <input value={accountId} onChange={(e) => setAccountId(e.target.value)} maxLength={100} />
          </label>
        )}
        <p className="small">
          <a href={KEY_PAGES[providerId]} target="_blank" rel="noreferrer">
            Get a key from {provider.name} ↗
          </a>
        </p>
        <div className="actions">
          <button disabled={!secret.trim() || action.busy}>{action.busy ? 'Please wait…' : 'Save and test'}</button>
          {credential && (
            <>
              <button type="button" className="ghost" onClick={() => step(test)} disabled={action.busy || !ai.enabled}>
                Test again
              </button>
              <button
                type="button"
                className="danger"
                onClick={() =>
                  step(async () => {
                    await api(path, { method: 'DELETE' });
                    setDone('Key removed.');
                  })
                }
                disabled={action.busy}
              >
                Remove key
              </button>
            </>
          )}
        </div>
      </form>
      {credential && (
        <p className="small">
          Saved key <strong>{credential.fingerprint}</strong>: {STATUS[credential.status]}.
        </p>
      )}
      {connected.length > 0 && (
        <form className="form" onSubmit={use}>
          <h3>How DHARA AI chooses</h3>
          <p className="muted small">
            It starts with the best model. If that one is out of quota or has an error, it moves to the next by itself.
          </p>
          <ol className="ai-order small">
            {ai.chain.slice(0, 6).map((c) => (
              <li key={`${c.provider}|${c.model}`}>
                {c.name} · {c.model}
              </li>
            ))}
          </ol>
          {ai.chain.length > 6 && <p className="muted small">and {ai.chain.length - 6} more backups.</p>}
          <label>
            Try first
            <select value={chosen} onChange={(e) => setFirst(e.target.value)}>
              <option value="">Automatic: the best available (recommended)</option>
              {connected.map((p) => (
                <optgroup key={p.id} label={p.name}>
                  {p.credential.models.map((m) => (
                    <option key={m} value={`${p.id}|${m}`}>
                      {m}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="check consent">
            <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} required />
            <span>
              I understand that my messages and a summary of internship records (progress, assignments, attendance, quiz
              scores) are sent to the companies whose keys I add, including a different one when switching after an
              error. Names are replaced by codes; phone numbers, emails, birth dates, photos and quiz questions are not
              sent. Those companies may keep a copy under their own terms.
            </span>
          </label>
          <button disabled={action.busy || !accepted}>{ai.noticeAccepted ? 'Save choice' : 'Turn on DHARA AI'}</button>
        </form>
      )}
      <ErrorText>{action.error}</ErrorText>
      {done && (
        <p className="success" role="status">
          {done}
        </p>
      )}
    </section>
  );
}

export default function AIProviders({ onReady }) {
  const ai = useApi('/ai/config', { live: false });
  if (!ai.data) return <Loading error={ai.error} />;
  return <Providers ai={ai.data} reload={ai.reload} onReady={onReady} />;
}
