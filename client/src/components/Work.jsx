// Shows a submitted answer, and older attempts if there are any.
import Sender from './Sender.jsx';
import { dateTimeText } from './ui.jsx';

function Attempt({ work }) {
  return (
    <>
      <p className="muted">Submitted {dateTimeText(work.submittedAt)}</p>
      <p className="pre">{work.answer}</p>
      {work.link && (
        <p>
          <a href={work.link} target="_blank" rel="noreferrer noopener">
            {work.link}
          </a>
        </p>
      )}
      {work.feedback && (
        <p className="feedback">
          <strong>Mentor feedback:</strong> {work.feedback}
        </p>
      )}
      {/* Only the newest attempt knows its reviewer; it is hidden again once the work is resubmitted. */}
      {work.reviewer && work.reviewedAt && (
        <p className="sender-line">
          <Sender person={work.reviewer} prefix="Reviewed by" when={dateTimeText(work.reviewedAt)} />
        </p>
      )}
    </>
  );
}

export default function Work({ submission }) {
  return (
    <>
      <Attempt work={submission} />
      {submission.history?.length > 0 && (
        <details>
          <summary>Earlier attempts ({submission.history.length})</summary>
          {submission.history.toReversed().map((old) => (
            <div className="old" key={old.submittedAt}>
              <Attempt work={old} />
            </div>
          ))}
        </details>
      )}
    </>
  );
}
