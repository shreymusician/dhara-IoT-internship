// One applicant's quiz attempts: score, warnings, answers and marking.
import { Link, useParams } from 'react-router-dom';
import { api, useApi } from '../../api.js';
import { ErrorText, Loading, formValues, useAction } from '../../components/ui.jsx';
import '../quiz/quiz.css';

const ENDED = {
  applicant: 'Submitted by the applicant',
  time: 'Submitted because the time ran out',
  violations: 'Submitted automatically after two violations',
};
const VIOLATION = {
  left: 'Left the test (changed tab or app)',
  copy: 'Tried to copy',
  cut: 'Tried to cut',
  paste: 'Tried to paste',
};

const when = (date) => new Date(date).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'medium' });

function Attempt({ attempt, reload }) {
  const action = useAction();
  const written = attempt.questions.some((q) => q.type === 'text');

  function saveMarks(event) {
    event.preventDefault();
    const marks = Object.fromEntries(
      Object.entries(formValues(event.currentTarget))
        .filter(([, value]) => value !== '')
        .map(([position, value]) => [position, Number(value)]),
    );
    action.run(async () => {
      await api(`/quiz/attempts/${attempt.id}/marks`, { method: 'PATCH', body: { marks } });
      reload();
    });
  }

  return (
    <form className="card form" onSubmit={saveMarks}>
      <h2>Attempt {attempt.number}</h2>
      {attempt.submittedAt ? (
        <>
          <p className="score">
            {attempt.score} / {attempt.total} marks
            {attempt.toMark > 0 && <span className="badge needs_changes">{attempt.toMark} to mark</span>}
          </p>
          <p className="muted small">
            {ENDED[attempt.endedBy]} · {when(attempt.submittedAt)}
          </p>
        </>
      ) : (
        <p className="notice">This test is running now.</p>
      )}
      {attempt.violations.length > 0 && (
        <div className="violations">
          <strong>Violations: {attempt.violations.length}</strong>
          <ul>
            {attempt.violations.map((v) => (
              <li key={v.at}>
                {VIOLATION[v.type]} · {when(v.at)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {attempt.submittedAt && (
        <details>
          <summary>See answers</summary>
          <ol className="answers">
            {attempt.questions.map((q, i) => {
              const answer = attempt.answers?.[i];
              return (
                <li key={i}>
                  <span className="topic">{q.category}</span>
                  <p className="pre">
                    <strong>{q.prompt}</strong>
                  </p>
                  {q.type === 'text' ? (
                    <>
                      <p className="pre written">{answer || <em className="muted">No answer</em>}</p>
                      <label className="mark">
                        Marks (out of {q.marks})
                        <input
                          type="number"
                          name={String(i)}
                          min={0}
                          max={q.marks}
                          defaultValue={attempt.earned[i] ?? ''}
                          key={attempt.earned[i] ?? 'unmarked'}
                        />
                      </label>
                    </>
                  ) : (
                    <>
                      <ul className="marked">
                        {q.options.map((option, o) => (
                          <li key={o} className={q.correct.includes(o) ? 'right' : answer?.includes(o) ? 'wrong' : ''}>
                            {option}
                            {answer?.includes(o) && <em> · chosen</em>}
                            {q.correct.includes(o) && <em> · right answer</em>}
                          </li>
                        ))}
                      </ul>
                      <p className="muted small">
                        {attempt.earned[i]} of {q.marks} marks
                      </p>
                    </>
                  )}
                </li>
              );
            })}
          </ol>
          <ErrorText>{action.error}</ErrorText>
          {written && <button disabled={action.busy}>Save marks</button>}
        </details>
      )}
    </form>
  );
}

export default function QuizResults() {
  const { id } = useParams();
  const { data, error, reload } = useApi(`/quiz/results/${id}`);
  if (!data) return <Loading error={error} />;
  const { person, sentAt, attempts } = data;

  return (
    <>
      <Link to="/interns" className="back">← Interns</Link>
      <h1>Quiz results: {person.name}</h1>
      <p className="muted">
        {person.email}
        {sentAt ? ` · quiz sent ${when(sentAt)}` : ' · quiz not sent yet'}
      </p>
      {attempts.length === 0 && <p className="card muted">No attempts yet.</p>}
      {attempts.map((attempt) => (
        <Attempt key={attempt.id} attempt={attempt} reload={reload} />
      ))}
    </>
  );
}
