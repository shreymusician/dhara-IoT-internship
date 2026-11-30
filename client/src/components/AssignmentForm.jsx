// Used both to create a new assignment and to edit one.
import { useState } from 'react';
import { useApi } from '../api.js';
import { ErrorText, Loading, formValues, useAction } from './ui.jsx';

export default function AssignmentForm({ initial, submitLabel, onSave, onCancel }) {
  const topics = useApi('/topics');
  const interns = useApi('/interns');
  const [chosen, setChosen] = useState(initial?.assignedTo ?? []);
  const { busy, error, run } = useAction();

  if (!topics.data || !interns.data) return <Loading error={topics.error || interns.error} />;

  // Inactive interns are listed only if they already have this assignment.
  const choices = interns.data.interns.filter((i) => i.active || chosen.includes(i.id));
  const allChosen = choices.length > 0 && choices.every((i) => chosen.includes(i.id));
  const toggle = (id) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  function submit(event) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    run(() => onSave({ ...values, assignedTo: chosen }));
  }

  return (
    <form className="card form" onSubmit={submit}>
      <label>
        Title
        <input name="title" defaultValue={initial?.title} maxLength={150} required />
      </label>
      <div className="row">
        <label>
          Topic
          <select name="topic" defaultValue={initial?.topic ?? ''} required>
            <option value="" disabled>
              Choose a topic
            </option>
            {topics.data.topics.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Due date (optional)
          <input type="date" name="dueDate" defaultValue={initial?.dueDate} />
        </label>
      </div>
      <label>
        Instructions
        <textarea name="description" rows={5} defaultValue={initial?.description} maxLength={5000} required />
      </label>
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
        <button disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
        <button type="button" className="ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
