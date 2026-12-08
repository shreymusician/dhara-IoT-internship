// One applicant's quiz attempts, open to every mentor and the Cohort Admin: score,
// percentage, pass or not, every part, warnings, and each answer.
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useApi } from '../../api.js';
import { Review, ScoreSummary } from '../../components/QuizScore.jsx';
import { Loading, dateTimeText } from '../../components/ui.jsx';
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

// The staff view of an attempt has the raw answers; turn them into the same review
// the applicant sees.
function reviewOf(attempt) {
  return attempt.questions.map((q, i) => {
    const chosen = attempt.answers?.[i] ?? [];
    return {
      category: q.category,
      prompt: q.prompt,
      options: q.options,
      correct: q.correct,
      chosen,
      right: attempt.earned[i] === q.marks,
    };
  });
}

function Attempt({ attempt, passPercent }) {
  return (
    <section className="card score-card">
      <h2>Attempt {attempt.number}</h2>
      {attempt.submittedAt ? (
        <>
          <p className="muted small">
            {ENDED[attempt.endedBy]} · {dateTimeText(attempt.submittedAt)}
          </p>
          <ScoreSummary result={attempt} passPercent={passPercent} />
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
                {VIOLATION[v.type]} · {dateTimeText(v.at)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {attempt.submittedAt && (
        <details>
          <summary>See every question and answer</summary>
          <Review review={reviewOf(attempt)} />
        </details>
      )}
    </section>
  );
}

export default function QuizResults() {
  const { id } = useParams();
  const { data, error } = useApi(`/quiz/results/${id}`);
  if (!data) return <Loading error={error} />;
  const { person, sentAt, attempts, passPercent } = data;

  return (
    <>
      <Link to="/quiz" className="back"><ArrowLeft size={16} className="ico" aria-hidden="true" /> Dhara Quiz</Link>
      <h1>Quiz results: {person.name}</h1>
      <p className="muted">
        {person.email}
        {sentAt ? ` · quiz sent ${dateTimeText(sentAt)}` : ' · quiz not sent yet'}
      </p>
      {attempts.length === 0 && <p className="card muted">No attempts yet.</p>}
      {attempts.map((attempt) => (
        <Attempt key={attempt.id} attempt={attempt} passPercent={passPercent} />
      ))}
    </>
  );
}
