// Completion certificates. Staff issue them to interns; an intern sees their own here and
// can print or save one as a PDF. Each carries a code that anyone can check at /verify.
import { useState } from 'react';
import { Award, Link2, Trash2 } from 'lucide-react';
import { api, useApi } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Select } from '../components/fields.jsx';
import { ErrorText, Loading, PageHead, dateText, formValues, useAction } from '../components/ui.jsx';
import { isStaff } from '../roles.js';
import './certificates.css';

// Today in the browser's own time zone, as "YYYY-MM-DD".
const todayText = () => new Date().toLocaleDateString('en-CA');

// The certificate itself. Printing the page shows only this sheet (see certificates.css).
export function Sheet({ certificate }) {
  return (
    <article className="cert-sheet">
      <div className="cert-frame">
        <p className="cert-brand">DHARA</p>
        <h2>{certificate.title}</h2>
        <p className="cert-lead">This is to certify that</p>
        <p className="cert-name">{certificate.internName}</p>
        {certificate.citation && <p className="cert-citation">{certificate.citation}</p>}
        <div className="cert-foot">
          <span>
            <b>{dateText(certificate.issuedOn)}</b>
            Date issued
          </span>
          <span>
            <b>{certificate.issuedByName}</b>
            Issued by
          </span>
          <span>
            <b>{certificate.code}</b>
            Verify at {window.location.host}/verify
          </span>
        </div>
      </div>
    </article>
  );
}

function IssueForm({ onDone, onCancel }) {
  const interns = useApi('/interns');
  const action = useAction();

  function submit(event) {
    event.preventDefault();
    const body = formValues(event.currentTarget);
    action.run(async () => {
      await api('/certificates', { method: 'POST', body });
      onDone();
    });
  }

  if (!interns.data) return <Loading error={interns.error} />;
  const options = interns.data.interns.map((i) => ({ value: i.id, label: i.name }));
  return (
    <form className="card form" onSubmit={submit}>
      <h2>Issue a certificate</h2>
      <Select label="Intern" name="intern" options={options} required placeholder="Choose an intern" />
      <label>
        Title
        <input name="title" defaultValue="Certificate of Completion" maxLength={100} required />
      </label>
      <label>
        <span>
          What they did <span className="optional">(optional)</span>
        </span>
        <textarea name="citation" rows={3} maxLength={300} placeholder="e.g. Completed the 8-week IoT internship and built a soil-moisture sensor node." />
      </label>
      <label>
        Date issued
        <input type="date" name="issuedOn" defaultValue={todayText()} required />
      </label>
      <ErrorText>{action.error}</ErrorText>
      <div className="row">
        <button type="submit" className="btn-add" disabled={action.busy}>
          {action.busy ? 'Issuing…' : 'Issue certificate'}
        </button>
        <button type="button" className="ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function Certificates() {
  const { user } = useAuth();
  const staff = isStaff(user);
  const { data, error, reload } = useApi('/certificates', { live: true });
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [confirming, setConfirming] = useState(null);
  const [copied, setCopied] = useState(null);
  const action = useAction();

  if (!data) return <Loading error={error} />;
  const shown = data.certificates.find((c) => c.id === openId) ?? null;

  function copyLink(c) {
    navigator.clipboard?.writeText(`${window.location.origin}/verify/${c.code}`);
    setCopied(c.id);
    setTimeout(() => setCopied(null), 2000);
  }

  function withdraw(c) {
    action.run(async () => {
      await api(`/certificates/${c.id}`, { method: 'DELETE' });
      setConfirming(null);
      if (openId === c.id) setOpenId(null);
      reload();
    });
  }

  return (
    <div className="certs">
      <PageHead
        title="Certificates"
        text={staff ? 'Issue completion certificates to interns.' : 'Certificates you have earned. Open one to print it or save it as a PDF.'}
      >
        {staff && !adding && (
          <button type="button" className="btn-add" onClick={() => setAdding(true)}>
            Issue a certificate
          </button>
        )}
      </PageHead>
      {adding && (
        <IssueForm
          onCancel={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            reload();
          }}
        />
      )}
      <ErrorText>{action.error}</ErrorText>

      {shown && (
        <section className="cert-view">
          <Sheet certificate={shown} />
          <div className="row cert-actions">
            <button type="button" className="btn-download" onClick={() => window.print()}>
              Print or save as PDF
            </button>
            <button type="button" className="ghost" onClick={() => setOpenId(null)}>
              Close
            </button>
          </div>
        </section>
      )}

      {data.certificates.length === 0 ? (
        <p className="empty">{staff ? 'No certificates issued yet.' : 'You have no certificates yet. They appear here when your mentor issues one.'}</p>
      ) : (
        <ul className="cert-list">
          {data.certificates.map((c) => (
            <li key={c.id} className="card">
              <Award className="ico cert-icon" aria-hidden="true" />
              <div className="cert-meta">
                <strong>{c.title}</strong>
                <span>
                  {staff ? `${c.internName} · ` : ''}
                  {dateText(c.issuedOn)} · {c.code}
                </span>
              </div>
              <div className="row">
                <button type="button" className="ghost" onClick={() => setOpenId(c.id)}>
                  View
                </button>
                <button type="button" className="ghost" onClick={() => copyLink(c)}>
                  <Link2 className="ico" aria-hidden="true" /> {copied === c.id ? 'Copied' : 'Copy link'}
                </button>
                {staff &&
                  (confirming === c.id ? (
                    <>
                      <button type="button" className="danger" disabled={action.busy} onClick={() => withdraw(c)}>
                        Withdraw it
                      </button>
                      <button type="button" className="ghost" onClick={() => setConfirming(null)}>
                        Keep
                      </button>
                    </>
                  ) : (
                    <button type="button" className="ghost" onClick={() => setConfirming(c.id)} aria-label={`Withdraw ${c.title} for ${c.internName}`}>
                      <Trash2 className="ico" aria-hidden="true" />
                    </button>
                  ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
