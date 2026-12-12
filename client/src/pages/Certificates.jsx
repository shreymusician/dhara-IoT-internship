// Certificates. Staff upload a certificate (a PDF or a picture they made) for an intern;
// an intern sees only their own here and can open or download it. Nothing is generated.
import { useState } from 'react';
import { Award, Download, ExternalLink, Trash2 } from 'lucide-react';
import { api, apiUploadFile, useApi } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Select } from '../components/fields.jsx';
import { FilePicker, MAX_BYTES, size } from '../components/FileBits.jsx';
import { ErrorText, Loading, PageHead, dateText, formValues, useAction } from '../components/ui.jsx';
import { useFileTicket } from '../components/useFileTicket.js';
import { isStaff } from '../roles.js';
import './certificates.css';

const ENDINGS = 'pdf, png, jpg, webp'; // keep in step with server/src/routes/certificates.js
// Today in the browser's own time zone, as "YYYY-MM-DD".
const todayText = () => new Date().toLocaleDateString('en-CA');
const fileUrl = (c, download) => `/api/certificates/${c.id}/file${download ? '?download=1' : ''}`;

function UploadForm({ onDone, onCancel }) {
  const interns = useApi('/interns');
  const [file, setFile] = useState(null);
  const action = useAction();

  function submit(event) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    action.run(async () => {
      if (!file) throw new Error('Please choose the certificate file.');
      if (file.size > MAX_BYTES) throw new Error('That file is too big. The limit is 10 MB.');
      await apiUploadFile('/certificates/file', file, {
        intern: values.intern,
        title: values.title,
        note: values.note,
        issuedOn: values.issuedOn,
      });
      onDone();
    });
  }

  if (!interns.data) return <Loading error={interns.error} />;
  const options = interns.data.interns.map((i) => ({ value: i.id, label: i.name }));
  return (
    <form className="card form" onSubmit={submit}>
      <h2>Upload a certificate</h2>
      <Select label="Intern" name="intern" options={options} required placeholder="Choose an intern" />
      <label>
        Title
        <input name="title" defaultValue="Certificate of Completion" maxLength={100} required />
      </label>
      <label>
        <span>
          Note <span className="optional">(optional)</span>
        </span>
        <textarea name="note" rows={2} maxLength={300} placeholder="e.g. Completed the 8-week IoT internship." />
      </label>
      <label>
        Date issued
        <input type="date" name="issuedOn" defaultValue={todayText()} required />
      </label>
      <FilePicker file={file} onPick={setFile} disabled={action.busy} endings={ENDINGS} />
      <ErrorText>{action.error}</ErrorText>
      <div className="row">
        <button type="submit" className="btn-add" disabled={action.busy}>
          {action.busy ? 'Uploading…' : 'Upload certificate'}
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
  const [confirming, setConfirming] = useState(null);
  const action = useAction();

  const ticketed = useFileTicket();

  if (!data) return <Loading error={error} />;

  function withdraw(c) {
    action.run(async () => {
      await api(`/certificates/${c.id}`, { method: 'DELETE' });
      setConfirming(null);
      reload();
    });
  }

  return (
    <div className="certs">
      <PageHead
        title="Certificates"
        text={staff ? 'Upload certificates for interns. They see only their own.' : 'Certificates your mentors have given you. Open or download them here.'}
      >
        {staff && !adding && (
          <button type="button" className="btn-add" onClick={() => setAdding(true)}>
            Upload a certificate
          </button>
        )}
      </PageHead>
      {adding && (
        <UploadForm
          onCancel={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            reload();
          }}
        />
      )}
      <ErrorText>{action.error}</ErrorText>

      {data.certificates.length === 0 ? (
        <p className="empty">{staff ? 'No certificates uploaded yet.' : 'You have no certificates yet. They appear here when your mentor uploads one.'}</p>
      ) : (
        <ul className="cert-list">
          {data.certificates.map((c) => (
            <li key={c.id} className="card">
              <Award className="ico cert-icon" aria-hidden="true" />
              <div className="cert-meta">
                <strong>{c.title}</strong>
                <span>
                  {staff ? `${c.internName} · ` : ''}
                  {dateText(c.issuedOn)}
                  {c.file ? ` · ${c.file.name} (${size(c.file.size)})` : ' · no file attached'}
                </span>
                {c.note && <span>{c.note}</span>}
              </div>
              <div className="row cert-actions">
                {c.file && (
                  <>
                    <a className="res-link-btn" href={ticketed(fileUrl(c))} target="_blank" rel="noopener noreferrer" {...(c.file.inline ? {} : { download: c.file.name })}>
                      <ExternalLink className="ico" aria-hidden="true" /> Open
                    </a>
                    <a className="res-link-btn" href={ticketed(fileUrl(c, true))} download={c.file.name}>
                      <Download className="ico" aria-hidden="true" /> Download
                    </a>
                  </>
                )}
                {staff &&
                  (confirming === c.id ? (
                    <>
                      <button type="button" className="danger" disabled={action.busy} onClick={() => withdraw(c)}>
                        Delete it
                      </button>
                      <button type="button" className="ghost" onClick={() => setConfirming(null)}>
                        Keep
                      </button>
                    </>
                  ) : (
                    <button type="button" className="ghost" onClick={() => setConfirming(c.id)} aria-label={`Delete ${c.title} for ${c.internName}`}>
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
