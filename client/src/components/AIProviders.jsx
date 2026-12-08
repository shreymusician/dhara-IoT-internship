// Each person connects their own AI keys here. DHARA AI then picks the best model
// by itself and switches to the next one if it fails.
import { useState } from 'react';
import { ArrowUpRight, Check } from 'lucide-react';
import { api, useApi } from '../api.js';
import { ErrorText, Loading, useAction } from './ui.jsx';
import { Select } from './fields.jsx';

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

// Short label and colour family for the little pill on each company card.
const PILL = {
  none: ['Not added', 'off'],
  untested: ['Not tested', 'wait'],
  valid: ['Working', 'good'],
  invalid: ['Rejected', 'bad'],
  unavailable: ['Unchecked', 'wait'],
};
const pillFor = (credential) => PILL[credential ? credential.status : 'none'] ?? PILL.untested;

// The three things that have to happen, shown as a progress strip.
function Steps({ steps }) {
  return (
    <ol className="ai-steps" aria-label="Setup progress">
      {steps.map((s, i) => (
        <li key={s.label} className={s.done ? 'done' : s.current ? 'current' : ''} aria-current={s.current ? 'step' : undefined}>
          <span className="ai-step-dot" aria-hidden="true">
            {s.done ? <Check size={14} strokeWidth={3} /> : i + 1}
          </span>
          <span>
            <strong>{s.label}</strong>
            <small>{s.hint}</small>
          </span>
        </li>
      ))}
    </ol>
  );
}

function Providers({ ai, reload, onReady }) {
  const [providerId, setProviderId] = useState(ai.active?.provider ?? ai.providers[0].id);
  const [secret, setSecret] = useState('');
  const [accountId, setAccountId] = useState('');
  // "" means automatic; otherwise "provider|model".
  const [first, setFirst] = useState(ai.pinned ? `${ai.pinned.provider}|${ai.pinned.model}` : '');
  const [accepted, setAccepted] = useState(ai.noticeAccepted);
  const [done, setDone] = useState('');
  const [showKey, setShowKey] = useState(false);
  const action = useAction();

  const provider = ai.providers.find((p) => p.id === providerId);
  const credential = provider.credential;
  const connected = ai.providers.filter((p) => p.credential?.status !== 'invalid' && p.credential?.models.length);
  const known = connected.some((p) => p.credential.models.some((m) => `${p.id}|${m}` === first));
  const chosen = known ? first : '';
  const path = `/ai/credentials/${providerId}`;
  const ready = Boolean(ai.enabled && ai.noticeAccepted && ai.active);

  const steps = [
    { label: 'Add a key', hint: 'From any AI company', done: ai.providers.some((p) => p.credential) },
    { label: 'Check it works', hint: 'We test it for you', done: connected.length > 0 },
    { label: 'Turn on', hint: 'Say you agree', done: ready },
  ];
  const firstOpen = steps.findIndex((s) => !s.done);
  if (firstOpen >= 0) steps[firstOpen].current = true;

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

  function pick(id) {
    setProviderId(id);
    setSecret('');
    setAccountId('');
    setShowKey(false);
    setDone('');
  }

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
    <div className="ai-setup-page">
      <section className="card ai-hero-card">
        <div>
          <h2>{ready ? 'DHARA AI is ready' : 'Set up DHARA AI'}</h2>
          <p className="muted">
            Bring your own key from one company or several. More keys mean more backups. Keys are stored encrypted and
            never shown again. Each company's limits and charges apply.
          </p>
        </div>
        <Steps steps={steps} />
        {!ai.enabled && <p className="notice">DHARA AI is currently switched off on this server.</p>}
        {ai.problem && (
          <p className="notice" role="alert">
            <strong>Server setup needed.</strong> {ai.problem}
          </p>
        )}
      </section>

      <section className="card form ai-providers settings">
        <h2>1 · Your AI keys</h2>
        <div className="ai-companies" role="group" aria-label="AI company">
          {ai.providers.map((p) => {
            const [label, tone] = pillFor(p.credential);
            return (
              <button
                type="button"
                key={p.id}
                className={`quiet ai-company${p.id === providerId ? ' selected' : ''}`}
                aria-pressed={p.id === providerId}
                onClick={() => pick(p.id)}
              >
                <strong>{p.name}</strong>
                <span className={`ai-pill ${tone}`}>{label}</span>
                {p.credential && <small className="muted">{p.credential.fingerprint}</small>}
              </button>
            );
          })}
        </div>

        <form className="form ai-key-form" onSubmit={save}>
          <h3>{provider.name}</h3>
          <label>
            {credential ? 'New API key (replaces the saved one)' : 'API key'}
            <span className="ai-secret">
              <input
                type={showKey ? 'text' : 'password'}
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                maxLength={512}
                autoComplete="off"
                spellCheck={false}
                placeholder={credential ? 'Paste a new key to replace it' : 'Paste your key here'}
              />
              <button type="button" className="quiet ai-small" onClick={() => setShowKey((v) => !v)} aria-pressed={showKey}>
                {showKey ? 'Hide' : 'Show'}
              </button>
            </span>
          </label>
          {provider.needsAccountId && (
            <label>
              Cloudflare account ID
              <input value={accountId} onChange={(e) => setAccountId(e.target.value)} maxLength={100} />
            </label>
          )}
          <p className="small">
            <a href={KEY_PAGES[providerId]} target="_blank" rel="noreferrer">
              Get a key from {provider.name} <ArrowUpRight size={14} className="ico" aria-hidden="true" />
            </a>
          </p>
          <div className="actions">
            <button disabled={!secret.trim() || action.busy || Boolean(ai.problem)}>{action.busy ? 'Please wait…' : 'Save and test'}</button>
            {credential && (
              <>
                <button type="button" className="ghost" onClick={() => step(test)} disabled={action.busy || !ai.enabled}>
                  Test again
                </button>
                <button
                  type="button"
                  className="danger"
                  onClick={() => {
                    if (!window.confirm(`Remove the saved ${provider.name} key?`)) return;
                    step(async () => {
                      await api(path, { method: 'DELETE' });
                      setDone('Key removed.');
                    });
                  }}
                  disabled={action.busy}
                >
                  Remove key
                </button>
              </>
            )}
          </div>
          {credential && (
            <p className="small">
              Saved key <strong>{credential.fingerprint}</strong>: {STATUS[credential.status]}.
              {credential.models.length > 0 && ` ${credential.models.length} models available.`}
            </p>
          )}
        </form>
        <ErrorText>{action.error}</ErrorText>
        {done && !connected.length && (
          <p className="success" role="status">
            {done}
          </p>
        )}
      </section>

      {connected.length > 0 && (
        <section className="card ai-providers settings">
          <form className="form" onSubmit={use}>
            <h2>2 · How DHARA AI chooses</h2>
            <p className="muted small">
              It starts with the best model. If that one is out of quota or has an error, it moves to the next by itself.
            </p>
            <ol className="ai-chain">
              {ai.chain.slice(0, 6).map((c, i) => (
                <li key={`${c.provider}|${c.model}`}>
                  <span className="ai-rank">{i + 1}</span>
                  <span>
                    <strong>{c.model}</strong>
                    <small className="muted">{c.name}</small>
                  </span>
                  {i === 0 && <span className="ai-pill good">tries first</span>}
                </li>
              ))}
            </ol>
            {ai.chain.length > 6 && <p className="muted small">and {ai.chain.length - 6} more backups.</p>}
            <Select
              label="Try first"
              hideOptional
              emptyLabel="Automatic: the best available (recommended)"
              value={chosen}
              onChange={(e) => setFirst(e.target.value)}
              options={connected.map((p) => ({
                group: p.name,
                options: p.credential.models.map((m) => ({ value: `${p.id}|${m}`, label: m })),
              }))}
            />
            <label className="check consent">
              <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} required />
              <span>
                I understand that my messages and a summary of internship records (progress, assignments, attendance,
                quiz scores) are sent to the companies whose keys I add, including a different one when switching after
                an error. Names are replaced by codes; phone numbers, emails, birth dates, photos and quiz questions are
                not sent. Those companies may keep a copy under their own terms.
              </span>
            </label>
            <button disabled={action.busy || !accepted}>{ai.noticeAccepted ? 'Save choice' : 'Turn on DHARA AI'}</button>
            {done && (
              <p className="success" role="status">
                {done}
              </p>
            )}
          </form>
        </section>
      )}
    </div>
  );
}

export default function AIProviders({ onReady }) {
  const ai = useApi('/ai/config', { live: false });
  if (!ai.data) return <Loading error={ai.error} />;
  return <Providers ai={ai.data} reload={ai.reload} onReady={onReady} />;
}
