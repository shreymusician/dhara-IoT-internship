// Each person connects their own AI key here, then chooses a model.
import { useState } from 'react';
import { api, useApi } from '../api.js';
import { ErrorText, Loading, useAction } from './ui.jsx';

const KEY_PAGES = {
  openai: 'https://platform.openai.com/api-keys',
  gemini: 'https://aistudio.google.com/apikey',
  groq: 'https://console.groq.com/keys',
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
  const [model, setModel] = useState('');
  const [accepted, setAccepted] = useState(ai.noticeAccepted);
  const [done, setDone] = useState('');
  const action = useAction();

  const provider = ai.providers.find((p) => p.id === providerId);
  const credential = provider.credential;
  const models = credential?.status === 'valid' ? credential.models : [];
  const inUse = ai.active?.provider === providerId ? ai.active.model : '';
  const chosen = models.includes(model) ? model : inUse || models[0] || '';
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
    setDone('The key works. Now choose a model below.');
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
    step(async () => {
      await api('/ai/preferences', {
        method: 'PUT',
        body: { provider: providerId, model: chosen, noticeVersion: ai.noticeVersion, accepted },
      });
      setDone('Ready! DHARA AI will use this model.');
      onReady?.();
    });
  }

  return (
    <section className="card form auth wide ai-providers">
      <h2>Your AI key</h2>
      <p className="muted">
        Use your own key from any one of these companies. It is stored encrypted and is never shown again. Their usage
        limits and charges apply to your key.
      </p>
      {!ai.enabled && <p className="notice">DHARA AI is currently switched off on this server.</p>}
      {ai.active && ai.noticeAccepted && (
        <p className="small">
          In use now: <strong>{ai.active.name}</strong> · {ai.active.model}
        </p>
      )}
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
      {models.length > 0 && (
        <form className="form" onSubmit={use}>
          <label>
            Model
            <select value={chosen} onChange={(e) => setModel(e.target.value)}>
              {models.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <label className="check consent">
            <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} required />
            <span>
              I understand that my messages and a summary of internship records (progress, assignments, attendance, quiz
              scores) are sent to this company. Names are replaced by codes; phone numbers, emails, birth dates, photos
              and quiz questions are not sent. The company may keep a copy under its own terms.
            </span>
          </label>
          <button disabled={action.busy || !accepted}>Use this model</button>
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
