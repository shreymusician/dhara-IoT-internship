// A quiz result everybody can read the same way: score, percentage, pass or not, and
// how each part went. Used for applicants, and for staff above the answers.
import './../pages/quiz/quiz.css';
import { Check, Minus, X } from 'lucide-react';

export function ScoreSummary({ result, passPercent = 40 }) {
  return (
    <div className="score-card">
      <p className="score">
        <span>
          {result.score} / {result.total}
        </span>
        <small>{result.percent}%</small>
        <span className={`badge ${result.passed ? 'approved' : 'overdue'}`}>
          {result.passed ? 'Passed' : `Below the ${passPercent}% pass mark`}
        </span>
      </p>
      <div className="score-bar" title={`Pass mark: ${passPercent}%`}>
        <div className="track">
          <div className="fill" style={{ width: `${Math.min(100, result.percent)}%` }} />
        </div>
        <span className="pass-line" style={{ left: `${passPercent}%` }} aria-hidden="true" />
      </div>
      <p className="pass-note">The line marks the {passPercent}% pass mark.</p>
      {result.byCategory?.length > 0 && (
        <ul className="parts" aria-label="Score by part">
          {result.byCategory.map((part) => (
            <li key={part.category}>
              <span>{part.category}</span>
              <div className="track">
                <div className="fill" style={{ width: `${part.total ? (part.score / part.total) * 100 : 0}%` }} />
              </div>
              <span className="numbers">
                {part.score}/{part.total}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Every question with the right answer and what the applicant chose.
export function Review({ review }) {
  return (
    <ol className="review">
      {review.map((q, i) => (
        <li key={i}>
          <span className="topic">{q.category}</span>
          <p className="pre">
            <strong>{q.prompt}</strong>
          </p>
          <ul className="marked">
            {q.options.map((option, o) => (
              <li key={o} className={q.correct.includes(o) ? 'right' : q.chosen.includes(o) ? 'wrong' : ''}>
                {option}
                {q.chosen.includes(o) && <em> · your answer</em>}
                {q.correct.includes(o) && <em> · right answer</em>}
              </li>
            ))}
          </ul>
          <p className={`verdict ${q.right ? 'right' : 'wrong'}`}>
            {q.right ? <><Check size={15} className="ico" aria-hidden="true" /> Right</> : q.chosen.length ? <><X size={15} className="ico" aria-hidden="true" /> Wrong</> : <><Minus size={15} className="ico" aria-hidden="true" /> Not answered</>}
          </p>
        </li>
      ))}
    </ol>
  );
}
