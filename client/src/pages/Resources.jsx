// Learning material, grouped by topic: web links and uploaded files (PDFs, pictures,
// documents, slides, spreadsheets...). Staff add them, everyone can open them.
import { useMemo, useRef, useState } from 'react';
import { api, apiUploadFile, useApi } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorText, Loading, formValues, useAction, PageHead } from '../components/ui.jsx';
import { Select } from '../components/fields.jsx';
import { isStaff } from '../roles.js';
import './resources.css';

const MAX_BYTES = 10 * 1024 * 1024; // keep in step with server/src/utils/files.js
const ENDINGS = 'pdf, png, jpg, gif, webp, doc, docx, xls, xlsx, ppt, pptx, txt, csv, zip';
const ACCEPT = ENDINGS.split(', ').map((e) => `.${e}`).join(',');

const size = (bytes) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
const kindOf = (r) => (r.file ? r.file.kind : 'Link');
const fileUrl = (r, download) => `/api/resources/${r._id}/file${download ? '?download=1' : ''}`;
const titleFrom = (name) => name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 150);

function Badge({ kind }) {
  return <span className={`res-badge kind-${kind.toLowerCase()}`}>{kind}</span>;
}

// A choose-or-drop box for one file.
function FilePicker({ file, onPick, disabled }) {
  const input = useRef(null);
  const [over, setOver] = useState(false);
  const take = (list) => {
    if (list?.[0]) onPick(list[0]);
  };
  return (
    <div
      className={`res-drop${over ? ' over' : ''}${file ? ' has-file' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (!disabled) take(e.dataTransfer.files);
      }}
    >
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        hidden
        disabled={disabled}
        onChange={(e) => {
          take(e.target.files);
          e.target.value = ''; // choosing the same file again still works
        }}
      />
      {file ? (
        <p>
          <strong>{file.name}</strong> <span className="muted">· {size(file.size)}</span>
        </p>
      ) : (
        <p>
          <strong>Drop a file here</strong>
          <span className="muted"> or choose one from your device</span>
        </p>
      )}
      <button type="button" className="quiet res-choose" onClick={() => input.current.click()} disabled={disabled}>
        {file ? 'Choose a different file' : 'Choose file'}
      </button>
      <small className="muted">Up to 10 MB. Allowed: {ENDINGS}.</small>
    </div>
  );
}

function AddForm({ topics, onDone, onCancel }) {
  const [mode, setMode] = useState('file');
  const [file, setFile] = useState(null);
  const [title, setTitle] = useState('');
  const action = useAction();

  function pick(chosen) {
    setFile(chosen);
    setTitle((old) => old || titleFrom(chosen.name));
  }

  function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = formValues(form);
    action.run(async () => {
      if (mode === 'link') {
        await api('/resources', { method: 'POST', body: { ...values, title } });
      } else {
        if (!file) throw new Error('Please choose a file first.');
        if (file.size > MAX_BYTES) throw new Error('That file is too big. The limit is 10 MB.');
        await apiUploadFile('/resources/file', file, { title, topic: values.topic, note: values.note });
      }
      onDone();
    });
  }

  return (
    <form className="card form res-form" onSubmit={submit}>
      <div className="res-mode" role="tablist" aria-label="What to add">
        {[
          ['file', 'Upload a file'],
          ['link', 'Add a web link'],
        ].map(([id, label]) => (
          <button
            type="button"
            role="tab"
            key={id}
            aria-selected={mode === id}
            className={`quiet${mode === id ? ' active' : ''}`}
            onClick={() => setMode(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {mode === 'file' && <FilePicker file={file} onPick={pick} disabled={action.busy} />}
      <div className="row">
        <label>
          Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} required />
        </label>
        <Select label="Topic" name="topic" placeholder="Choose a topic" required options={topics} />
      </div>
      {mode === 'link' && (
        <label>
          Link
          <input type="url" name="link" placeholder="https://" maxLength={500} required />
        </label>
      )}
      <label>
        Note (optional)
        <input name="note" maxLength={500} />
      </label>
      <ErrorText>{action.error}</ErrorText>
      <div className="actions">
        <button disabled={action.busy}>{action.busy ? (mode === 'file' ? 'Uploading…' : 'Adding…') : 'Add resource'}</button>
        <button type="button" className="ghost" onClick={onCancel} disabled={action.busy}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Item({ r, onDelete, busy }) {
  const open = !r.file || r.file.inline;
  return (
    <li className="res-item">
      {r.file?.isImage ? (
        <a className="res-thumb" href={fileUrl(r)} target="_blank" rel="noopener noreferrer" aria-label={`Open ${r.title}`}>
          <img src={fileUrl(r)} alt="" loading="lazy" />
        </a>
      ) : (
        <Badge kind={kindOf(r)} />
      )}
      <div className="res-text">
        <a href={r.file ? fileUrl(r) : r.link} target="_blank" rel="noopener noreferrer" {...(open ? {} : { download: r.file.name })}>
          {r.title}
        </a>
        <span className="muted small">
          {r.file ? `${r.file.name} · ${size(r.file.size)}` : new URL(r.link).hostname.replace(/^www\./, '')}
        </span>
        {r.note && <span className="muted">{r.note}</span>}
      </div>
      <div className="res-actions">
        {r.file && (
          <a className="res-link-btn" href={fileUrl(r, true)} download={r.file.name}>
            Download
          </a>
        )}
        {r.canDelete && (
          <button className="danger quiet" onClick={() => onDelete(r)} disabled={busy}>
            Delete
          </button>
        )}
      </div>
    </li>
  );
}

export default function Resources() {
  const canAdd = isStaff(useAuth().user);
  const topics = useApi('/topics');
  const { data, error, reload } = useApi('/resources');
  const action = useAction();
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState('All');
  const [query, setQuery] = useState('');

  function remove(item) {
    if (!window.confirm(`Delete the resource "${item.title}"?`)) return;
    action.run(async () => {
      await api(`/resources/${item._id}`, { method: 'DELETE' });
      reload();
    });
  }

  const resources = data?.resources;
  const kinds = useMemo(() => {
    const counts = new Map();
    (resources ?? []).forEach((r) => counts.set(kindOf(r), (counts.get(kindOf(r)) ?? 0) + 1));
    return [...counts];
  }, [resources]);

  if (!data || !topics.data) return <Loading error={error || topics.error} />;

  const q = query.trim().toLowerCase();
  const shown = data.resources.filter(
    (r) =>
      (kind === 'All' || kindOf(r) === kind) &&
      (!q || `${r.title} ${r.note} ${r.file?.name ?? ''}`.toLowerCase().includes(q)),
  );
  const groups = topics.data.topics
    .map((topic) => [topic, shown.filter((r) => r.topic === topic)])
    .filter(([, items]) => items.length > 0);

  return (
    <>
      <PageHead title="Learning resources" text="Links, PDFs, pictures and documents, grouped by topic.">
        {canAdd && !adding && <button onClick={() => setAdding(true)}>+ Add resource</button>}
      </PageHead>
      {adding && (
        <AddForm
          topics={topics.data.topics}
          onCancel={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            reload();
          }}
        />
      )}
      <ErrorText>{action.error}</ErrorText>
      {data.resources.length > 0 && (
        <div className="res-filter">
          <div className="res-chips" role="group" aria-label="Show">
            {[['All', data.resources.length], ...kinds].map(([name, count]) => (
              <button
                type="button"
                key={name}
                className={`quiet res-chip${kind === name ? ' active' : ''}`}
                aria-pressed={kind === name}
                onClick={() => setKind(name)}
              >
                {name} <span>{count}</span>
              </button>
            ))}
          </div>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search resources"
            aria-label="Search resources"
          />
        </div>
      )}
      {data.resources.length === 0 && <p className="muted">No resources yet.</p>}
      {data.resources.length > 0 && groups.length === 0 && <p className="muted">Nothing matches that.</p>}
      {groups.map(([topic, items]) => (
        <section className="card" key={topic}>
          <h2>
            {topic} <span className="count">{items.length}</span>
          </h2>
          <ul className="list res-list">
            {items.map((r) => (
              <Item key={r._id} r={r} onDelete={remove} busy={action.busy} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
