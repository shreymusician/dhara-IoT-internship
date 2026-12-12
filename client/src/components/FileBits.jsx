// Small pieces for anything that accepts file uploads: size text, type tag, drop box.
import { useRef, useState } from 'react';
import '../pages/resources.css';

export const MAX_BYTES = 10 * 1024 * 1024; // keep in step with server/src/utils/files.js
export const ENDINGS = 'pdf, png, jpg, gif, webp, doc, docx, xls, xlsx, ppt, pptx, txt, csv, zip, ino, cpp, h, py';
export const ACCEPT = ENDINGS.split(', ').map((e) => `.${e}`).join(',');

export const size = (bytes) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
export function Badge({ kind }) {
  return <span className={`res-badge kind-${kind.toLowerCase()}`}>{kind}</span>;
}

// A choose-or-drop box for one file.
// "endings" narrows the allowed file types, for example 'pdf, png, jpg, webp'.
export function FilePicker({ file, onPick, disabled, endings = ENDINGS }) {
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
        accept={endings.split(', ').map((e) => `.${e}`).join(',')}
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
      <small className="muted">Up to 10 MB. Allowed: {endings}.</small>
    </div>
  );
}
