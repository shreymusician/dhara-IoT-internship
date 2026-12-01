// People waiting to join. The Cohort Admin and mentors can approve or reject.
import { Link } from 'react-router-dom';
import { api, useApi } from '../api.js';
import Avatar from './Avatar.jsx';
import ProfileDetails from './ProfileDetails.jsx';
import { ErrorText, useAction } from './ui.jsx';

// Where an applicant is with the Dhara Quiz.
function quizText(quiz) {
  if (!quiz.sentAt) return 'Quiz not sent yet';
  if (quiz.attempts === 0) return 'Quiz sent, not started';
  const parts = [];
  if (quiz.inProgress) parts.push('Taking the quiz now');
  if (quiz.best) parts.push(`Best score ${quiz.best.score}/${quiz.best.total}`);
  parts.push(`${quiz.attempts} of 2 attempts used`);
  if (quiz.toMark) parts.push(`${quiz.toMark} written to mark`);
  if (quiz.violations) parts.push(`${quiz.violations} ${quiz.violations === 1 ? 'violation' : 'violations'}`);
  return parts.join(' · ');
}

export default function JoinRequests({ onApproved }) {
  const { data, error, reload } = useApi('/interns/requests');
  const action = useAction();

  function sendQuiz(person) {
    action.run(async () => {
      await api(`/quiz/send/${person.id}`, { method: 'POST' });
      reload();
    });
  }

  function approve(person) {
    // The quiz comes first, but staff can still decide to go ahead without it.
    const unfinished = person.quiz.completed === 0;
    if (unfinished && !window.confirm(`${person.name} has not completed the Dhara Quiz. Approve anyway?`)) return;
    action.run(async () => {
      await api(`/interns/requests/${person.id}/approve`, { method: 'POST' });
      reload();
      onApproved();
    });
  }

  function reject(person) {
    if (!window.confirm(`Reject ${person.name} (${person.email})? They will see that the application was not approved, and their details will be deleted.`)) return;
    action.run(async () => {
      await api(`/interns/requests/${person.id}/reject`, { method: 'POST' });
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
          {data.requests.map((person) => (
            <li key={person.id}>
              <div className="name-cell">
                <Avatar person={person} />
                <div className="who-text">
                  <strong>{person.name}</strong>
                  <span className="muted">{[person.email, person.college].filter(Boolean).join(' · ')}</span>
                </div>
              </div>
              <div className={`actions request-actions${!person.quiz.sentAt ? ' has-send' : ''}`}>
                {!person.quiz.sentAt && (
                  <button onClick={() => sendQuiz(person)} disabled={action.busy}>
                    Send Dhara Quiz
                  </button>
                )}
                <button className={person.quiz.completed ? '' : 'ghost'} onClick={() => approve(person)} disabled={action.busy}>
                  Approve
                </button>
                <button className="danger" onClick={() => reject(person)} disabled={action.busy}>
                  Reject
                </button>
              </div>
              <p className="quiz-state">
                {quizText(person.quiz)}
                {person.quiz.attempts > 0 && <Link to={`/quiz/results/${person.id}`}>See results</Link>}
              </p>
              <details>
                <summary>See sign-up details</summary>
                <ProfileDetails profile={person.profile} />
              </details>
            </li>
          ))}
      </ul>
    </section>
  );
}
