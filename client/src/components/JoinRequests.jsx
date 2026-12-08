// People waiting to join. The Cohort Admin and mentors can approve or reject.
import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { api, useApi } from '../api.js';
import Avatar from './Avatar.jsx';
import ProfileDetails from './ProfileDetails.jsx';
import { ErrorText, useAction } from './ui.jsx';

// Where an applicant is with the Dhara Quiz, as [badge colour, words].
function quizBadges(quiz) {
  if (!quiz.sentAt) return [['pending', 'Quiz not sent yet']];
  if (quiz.attempts === 0) return [['submitted', 'Quiz sent, not started']];
  const badges = [];
  if (quiz.inProgress) badges.push(['needs_changes', 'Taking the quiz now']);
  if (quiz.best) badges.push([quiz.passed ? 'approved' : 'overdue', `Best ${quiz.best.score}/${quiz.best.total} (${quiz.best.percent}%) · ${quiz.passed ? 'passed' : 'not passed'}`]);
  badges.push(['pending', `${quiz.attempts} of 2 attempts used`]);
  if (quiz.violations) badges.push(['overdue', `${quiz.violations} ${quiz.violations === 1 ? 'violation' : 'violations'}`]);
  return badges;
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
              <div className="actions request-actions">
                <button
                  className={person.quiz.sentAt ? 'btn-send sent' : 'btn-send'}
                  onClick={() => sendQuiz(person)}
                  disabled={action.busy || Boolean(person.quiz.sentAt)}
                >
                  {person.quiz.sentAt ? <><Check size={15} className="ico" aria-hidden="true" /> Quiz sent</> : 'Send Dhara Quiz'}
                </button>
                <button className={person.quiz.completed ? 'btn-approve' : 'btn-approve ghost'} onClick={() => approve(person)} disabled={action.busy}>
                  Approve
                </button>
                <button className="danger" onClick={() => reject(person)} disabled={action.busy}>
                  Reject
                </button>
              </div>
              <p className="quiz-state">
                {quizBadges(person.quiz).map(([colour, text]) => (
                  <span className={`badge ${colour}`} key={text}>
                    {text}
                  </span>
                ))}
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
