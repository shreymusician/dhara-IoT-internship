// Cohort Admin only: a dropdown of active mentors.
import { useApi } from '../api.js';

// Pass value + onChange to control it, or name + defaultValue inside a form.
export default function MentorSelect({ label = 'Mentor', current = '', ...props }) {
  const { data } = useApi('/mentors');
  // Only active mentors, plus the current one so the box never looks empty.
  const mentors = data?.mentors.filter((m) => m.active || m.id === current) ?? [];

  return (
    <label>
      {label}
      {/* The key makes the box pick up its starting value once the list has arrived. */}
      {/* Disabled until then, so saving early can never remove someone's mentor. */}
      <select key={data ? 'ready' : 'loading'} disabled={!data} {...props}>
        <option value="">No mentor yet</option>
        {mentors.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </select>
    </label>
  );
}
