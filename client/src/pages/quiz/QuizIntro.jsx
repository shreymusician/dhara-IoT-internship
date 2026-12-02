// On the applicant's status page: instructions, rules and the "Start" button.
import { useState } from 'react';
import { api } from '../../api.js';
import { ErrorText, useAction } from '../../components/ui.jsx';
import './quiz.css';

const ENDED = {
  applicant: 'submitted',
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
      {quiz.history.map((a) => (
        <p className="notice" key={a.number}>
          Attempt {a.number} was {ENDED[a.endedBy]}.
        </p>
      ))}
      {left === 0 ? (
        <p>You have used both attempts. Your mentor will review your results.</p>
      ) : (
        <>
          <p>
            <strong>
              {quiz.questionCount} {quiz.questionCount === 1 ? 'question' : 'questions'} · {quiz.totalMarks} marks ·{' '}
              {quiz.minutes} {quiz.minutes === 1 ? 'minute' : 'minutes'}
            </strong>
            <br />
            {left} of {quiz.maxAttempts} attempts left. Start whenever you are ready.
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
          <button type="button" onClick={start} disabled={!agreed || action.busy}>
            Start attempt {quiz.attemptsUsed + 1}
          </button>
          {!agreed && <p className="muted small">Tick the box above to start.</p>}
        </>
      )}
    </section>
  );
}
