// Used both to create a new assignment and to edit one. A new assignment can also line up
// files to attach; they are uploaded right after it is created (editing: use the Files card).
import { useState } from 'react';
import { useApi } from '../api.js';
import { MAX_FILES } from './Attachments.jsx';
import { FilePicker, MAX_BYTES, size } from './FileBits.jsx';
import { ErrorText, Loading, formValues, useAction } from './ui.jsx';
import { Select } from './fields.jsx';

export default function AssignmentForm({ initial, submitLabel, onSave, onCancel }) {
  const topics = useApi('/topics');
  const interns = useApi('/interns');
  const [chosen, setChosen] = useState(initial?.assignedTo ?? []);
  const [queued, setQueued] = useState([]);
  const [fileError, setFileError] = useState('');
  const { busy, error, run } = useAction();

  if (!topics.data || !interns.data) return <Loading error={topics.error || interns.error} />;

  // Inactive interns are listed only if they already have this assignment.
  const choices = interns.data.interns.filter((i) => i.active || chosen.includes(i.id));
  const allChosen = choices.length > 0 && choices.every((i) => chosen.includes(i.id));
  const toggle = (id) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  function submit(event) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    run(() => onSave({ ...values, assignedTo: chosen }, queued));
  }

  function queue(file) {
    setFileError('');
    if (file.size > MAX_BYTES) return setFileError(`${file.name} is too big. The limit is 10 MB.`);
    if (queued.length >= MAX_FILES) return setFileError(`You can attach up to ${MAX_FILES} files.`);
    setQueued((q) => [...q, file]);
  }

  return (
    <form className="card form" onSubmit={submit}>
      <label>
        Title
        <input name="title" defaultValue={initial?.title} maxLength={150} required />
      </label>
      <div className="row">
        <Select label="Topic" name="topic" defaultValue={initial?.topic ?? ''} placeholder="Choose a topic" required options={topics.data.topics} />
        <label>
          Due date (optional)
          <input type="date" name="dueDate" defaultValue={initial?.dueDate} />
        </label>
      </div>
      <label>
        Instructions
        <textarea name="description" rows={5} defaultValue={initial?.description} maxLength={5000} required />
      </label>
      {!initial && (
        <fieldset className="files-field">
          <legend>Files (optional)</legend>
          {queued.length > 0 && (
            <ul className="list">
              {queued.map((f, i) => (
                <li key={`${f.name}-${i}`}>
                  <div>
                    <strong>{f.name}</strong>
                    <span className="muted small">{size(f.size)}</span>
                  </div>
                  <button type="button" className="danger quiet" onClick={() => setQueued((q) => q.filter((_, n) => n !== i))}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          {queued.length < MAX_FILES && <FilePicker file={null} onPick={queue} disabled={busy} />}
          <ErrorText>{fileError}</ErrorText>
        </fieldset>
      )}
      <fieldset>
        <legend>Assign to</legend>
        {choices.length === 0 && <p className="muted">Add an intern first.</p>}
        {choices.length > 0 && (
          <label className="check">
            <input
              type="checkbox"
              checked={allChosen}
              onChange={() => setChosen(allChosen ? [] : choices.map((i) => i.id))}
            />
            <strong>Everyone</strong>
          </label>
        )}
        {choices.map((i) => (
          <label className="check" key={i.id}>
            <input type="checkbox" checked={chosen.includes(i.id)} onChange={() => toggle(i.id)} />
            {i.name}
          </label>
        ))}
      </fieldset>
      <ErrorText>{error}</ErrorText>
      <div className="actions">
        <button className="btn-save" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
        <button type="button" className="ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
