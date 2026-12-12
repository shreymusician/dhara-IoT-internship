// A list of files on an assignment (up to 8): the staff's brief, or an intern's work.
// Whoever "canEdit" can add and remove them.
import { api, apiUploadFile } from '../api.js';
import { Badge, FilePicker, MAX_BYTES, size } from './FileBits.jsx';
import { ErrorText, useAction } from './ui.jsx';
import { useFileTicket } from './useFileTicket.js';

export const MAX_FILES = 8; // keep in step with server/src/routes/assignments.js

export default function Attachments({
  base,
  files,
  canEdit,
  onChange,
  title = 'Files',
  empty = 'No files yet. Attach a brief, a picture or a datasheet.',
  from = 'this assignment',
}) {
  const action = useAction();
  const ticketed = useFileTicket();
  const url = (f, download) => `/api${base}/files/${f.id}${download ? '?download=1' : ''}`;

  if (!canEdit && files.length === 0) return null;

  function add(file) {
    action.run(async () => {
      if (file.size > MAX_BYTES) throw new Error('That file is too big. The limit is 10 MB.');
      await apiUploadFile(`${base}/files`, file, {});
      onChange();
    });
  }

  function remove(f) {
    if (!window.confirm(`Remove "${f.name}" from ${from}?`)) return;
    action.run(async () => {
      await api(`${base}/files/${f.id}`, { method: 'DELETE' });
      onChange();
    });
  }

  return (
    <section className="card">
      <h2>
        {title} {files.length > 0 && <span className="count">{files.length}</span>}
      </h2>
      {files.length === 0 && <p className="muted">{empty}</p>}
      <ul className="list res-list">
        {files.map((f) => (
          <li className="res-item" key={f.id}>
            {f.isImage ? (
              <a className="res-thumb" href={ticketed(url(f))} target="_blank" rel="noopener noreferrer" aria-label={`Open ${f.name}`}>
                <img src={url(f)} alt="" loading="lazy" />
              </a>
            ) : (
              <Badge kind={f.kind} />
            )}
            <div className="res-text">
              <a href={ticketed(url(f))} target="_blank" rel="noopener noreferrer" {...(f.inline ? {} : { download: f.name })}>
                {f.name}
              </a>
              <span className="muted small">
                {f.kind} · {size(f.size)}
              </span>
            </div>
            <div className="res-actions">
              <a className="res-link-btn" href={ticketed(url(f, true))} download={f.name}>
                Download
              </a>
              {canEdit && (
                <button className="danger quiet" onClick={() => remove(f)} disabled={action.busy}>
                  Remove
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <ErrorText>{action.error}</ErrorText>
      {canEdit && files.length < MAX_FILES && (
        <div className="res-attach">
          <FilePicker file={null} onPick={add} disabled={action.busy} />
          {action.busy && <p className="muted small">Uploading…</p>}
        </div>
      )}
    </section>
  );
}
