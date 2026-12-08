// On the applicant's status page: what the quiz is, the rules, the "Start" button, and
// the score of every finished attempt.
import { useState } from 'react';
import { api } from '../../api.js';
import { Review, ScoreSummary } from '../../components/QuizScore.jsx';
import { ErrorText, dateTimeText, useAction } from '../../components/ui.jsx';
import './quiz.css';

const ENDED = {
  applicant: 'submitted by you',
  time: 'submitted when the time ran out',
  violations: 'submitted automatically after two violations',
};

export default function QuizIntro({ quiz, onState }) {
  const [agreed, setAgreed] = useState(false);
  const action = useAction();
  const left = quiz.maxAttempts - quiz.attemptsUsed;

  function start() {
    action.run(async () => onState(await api('/quiz/mine/start', { method: 'POST' })));
  }

  return (
    <section className="quiz-intro">
      <h2>{quiz.title}</h2>

      {quiz.history.map((result) => (
        <div className="card score-card" key={result.number}>
          <h3>Your result, attempt {result.number}</h3>
          <p className="muted small">
            {dateTimeText(result.submittedAt)} · {ENDED[result.endedBy]}
            {result.violations > 0 && ` · ${result.violations} ${result.violations === 1 ? 'violation' : 'violations'}`}
          </p>
          <ScoreSummary result={result} passPercent={quiz.passPercent} />
          {result.review && (
            <details>
              <summary>See which answers were right</summary>
              <Review review={result.review} />
            </details>
          )}
        </div>
      ))}

      {quiz.passed && (
        <p className="notice">
          You reached the {quiz.passPercent}% pass mark. A mentor will now review your application.
          {left > 0 && ' Your second attempt is optional.'}
        </p>
      )}

      {left === 0 ? (
        <p>
          You have used both attempts.{' '}
          {quiz.passed ? 'Your best result is above.' : `You did not reach the ${quiz.passPercent}% pass mark.`} Your
          mentor will review your application.
        </p>
      ) : (
        <>
          <ul className="facts" aria-label="About the quiz">
            <li>{quiz.questionCount} questions</li>
            <li>{quiz.totalMarks} marks</li>
            <li>{quiz.minutes} minutes</li>
            <li>Pass mark {quiz.passPercent}% ({quiz.passMarks} marks)</li>
          </ul>
          <p>
            Questions come from three parts:{' '}
            {quiz.parts.map((part, i) => (
              <span key={part.category}>
                {i > 0 && ', '}
                <strong>{part.count}</strong> {part.category}
              </span>
            ))}
            . You have {left} of {quiz.maxAttempts} attempts left. Each attempt is a new set of questions, so your second
            attempt never repeats the first.
          </p>
          {quiz.instructions && <p className="pre">{quiz.instructions}</p>}
          <h3>Test rules</h3>
          <ul>
            <li>The timer starts when you press Start and keeps running until you submit.</li>
            <li>Do not change browser tabs, open other apps, or close or reload this page.</li>
            <li>Do not copy, cut or paste.</li>
            <li>
              Each time you break a rule it is recorded. The <strong>second violation submits the test</strong> at once.
            </li>
            <li>Before starting, silence calls and notifications, charge your device and check your internet.</li>
          </ul>
          <label className="check">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
            <span>I have read the instructions and rules.</span>
          </label>
          <ErrorText>{action.error}</ErrorText>
          <button type="button" className="btn-start" onClick={start} disabled={!agreed || action.busy}>
            Start attempt {quiz.attemptsUsed + 1}
          </button>
          {!agreed && <p className="muted small">Tick the box above to start.</p>}
        </>
      )}
    </section>
  );
}
