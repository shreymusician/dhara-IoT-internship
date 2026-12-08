// The Dhara Quiz for staff. Nobody writes it: it is made automatically for every
// applicant. Staff see the rules and send it, then read the scores.
import { Link } from 'react-router-dom';
import { api, useApi } from '../../api.js';
import { ErrorText, Loading, dateTimeText, useAction } from '../../components/ui.jsx';
import '../quiz/quiz.css';

function status(person) {
  if (!person.sentAt) return ['pending', 'Not sent yet'];
  if (person.attempts === 0) return ['submitted', 'Sent, not started'];
  if (person.inProgress) return ['needs_changes', 'Taking it now'];
  return person.passed ? ['approved', 'Passed'] : ['overdue', 'Not passed'];
}

export default function QuizOverview() {
  const { data, error, reload } = useApi('/quiz/overview');
  const action = useAction();
  if (!data) return <Loading error={error} />;
  const { rules, applicants } = data;
  const unsent = applicants.filter((p) => !p.sentAt);

  function send(path) {
    action.run(async () => {
      await api(path, { method: 'POST' });
      reload();
    });
  }

  return (
    <>
      <h1>Dhara Quiz</h1>
      <p className="muted">
        The quiz makes itself. Press send, and each applicant gets their own set of questions, chosen at random from the
        question pool. Nothing to write or set up.
      </p>

      <section className="card">
        <h2>How it works</h2>
        <ul className="facts">
          <li>{rules.questions} questions</li>
          <li>{rules.minutes} minutes</li>
          <li>{rules.attempts} attempts each</li>
          <li>
            Pass mark {rules.passPercent}% ({rules.passMarks} marks)
          </li>
        </ul>
        <div className="table-wrap">
          <table className="quiz-table rules-table">
            <thead>
              <tr>
                <th>Part</th>
                <th>In pool</th>
                <th>Per attempt</th>
                <th>Share</th>
              </tr>
            </thead>
            <tbody>
              {rules.parts.map((part) => (
                <tr key={part.category}>
                  <td>
                    <strong>{part.category}</strong>
                  </td>
                  <td>{part.inPool}</td>
                  <td>{part.count}</td>
                  <td>{Math.round((part.count / rules.questions) * 100)}%</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                <td>{rules.parts.reduce((sum, p) => sum + p.inPool, 0)}</td>
                <td>{rules.questions}</td>
                <td>100%</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="muted small">
          The second attempt never repeats a question from the first. Applicants see their score, percentage, pass or fail
          and the right answers straight after each attempt, and so do you.
        </p>
      </section>

      <section className="card">
        <div className="row-between">
          <h2>Applicants</h2>
          <button className="btn-send" onClick={() => send('/quiz/send-all')} disabled={action.busy || unsent.length === 0}>
            {unsent.length ? `Send quiz to ${unsent.length} waiting` : 'Everyone has the quiz'}
          </button>
        </div>
        <ErrorText>{action.error}</ErrorText>
        {applicants.length === 0 && <p className="muted">Nobody is waiting for approval right now.</p>}
        <div className="table-wrap">
          {applicants.length > 0 && (
            <table className="quiz-table stack">
              <thead>
                <tr>
                  <th>Applicant</th>
                  <th>Status</th>
                  <th>Best score</th>
                  <th>Attempts</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {applicants.map((person) => {
                  const [colour, text] = status(person);
                  return (
                    <tr key={person.id}>
                      <td data-label="Applicant">
                        <div>
                        <strong>{person.name}</strong>
                        <br />
                        <span className="muted small">{person.email}</span>
                        {person.sentAt && (
                          <>
                            <br />
                            <span className="muted small">Sent {dateTimeText(person.sentAt)}</span>
                          </>
                        )}
                        </div>
                      </td>
                      <td data-label="Status">
                        <span className={`badge ${colour}`}>{text}</span>
                        {person.violations > 0 && (
                          <span className="badge overdue">
                            {person.violations} {person.violations === 1 ? 'violation' : 'violations'}
                          </span>
                        )}
                      </td>
                      <td data-label="Best score">{person.best ? `${person.best.score}/${person.best.total} (${person.best.percent}%)` : '-'}</td>
                      <td data-label="Attempts">
                        {person.attempts} of {rules.attempts}
                      </td>
                      <td data-label="" className="actions">
                        {!person.sentAt && (
                          <button className="ghost btn-send" onClick={() => send(`/quiz/send/${person.id}`)} disabled={action.busy}>
                            Send quiz
                          </button>
                        )}
                        {person.attempts > 0 && <Link to={`/quiz/results/${person.id}`}>See results</Link>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </>
  );
}
