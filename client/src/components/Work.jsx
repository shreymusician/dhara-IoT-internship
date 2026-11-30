// Shows a submitted answer, and older attempts if there are any.
const when = (value) => new Date(value).toLocaleString('en-IN');

function Attempt({ work }) {
  return (
    <>
      <p className="muted">Submitted {when(work.submittedAt)}</p>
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
