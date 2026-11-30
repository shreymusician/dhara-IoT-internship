// Mentor's list of people waiting to join.
import { AnimatePresence, motion } from 'motion/react';
import { api, useApi } from '../api.js';
import { ErrorText, useAction } from './ui.jsx';

export default function JoinRequests({ onApproved }) {
  const { data, error, reload } = useApi('/interns/requests');
  const action = useAction();

  function approve(person) {
    action.run(async () => {
      await api(`/interns/requests/${person.id}/approve`, { method: 'POST' });
      reload();
      onApproved();
    });
  }

  function reject(person) {
    if (!window.confirm(`Reject ${person.name} (${person.email})? The request will be deleted.`)) return;
    action.run(async () => {
      await api(`/interns/requests/${person.id}`, { method: 'DELETE' });
      reload();
    });
  }

  if (error) return <ErrorText>{error}</ErrorText>;
  if (!data || data.requests.length === 0) return null;

  return (
    <section className="card requests">
      <h2>Join requests ({data.requests.length})</h2>
      <p className="muted small">Approve only people you recognise. Email addresses are not verified.</p>
      <ErrorText>{action.error}</ErrorText>
      <ul>
        <AnimatePresence>
          {data.requests.map((person) => (
            <motion.li
              key={person.id}
              initial={{ opacity: 0, x: -16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 40 }}
            >
              <div>
                <strong>{person.name}</strong>
                <span className="muted">
                  {[person.email, person.college, person.batch].filter(Boolean).join(' · ')}
                </span>
              </div>
              <div className="actions">
                <button onClick={() => approve(person)} disabled={action.busy}>
                  Approve
                </button>
                <button className="danger" onClick={() => reject(person)} disabled={action.busy}>
                  Reject
                </button>
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </section>
  );
}
