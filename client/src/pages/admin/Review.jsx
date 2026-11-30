import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, useApi } from '../../api.js';
import Work from '../../components/Work.jsx';
import { ErrorText, Loading, StatusBadge, formValues, useAction } from '../../components/ui.jsx';

export default function Review() {
  const { id } = useParams();
  const { data, error, reload } = useApi(`/submissions/${id}`);
  const [saved, setSaved] = useState(false);
  const action = useAction();

  if (!data) return <Loading error={error} />;
  const { submission } = data;

  function review(event) {
    event.preventDefault();
    const { feedback } = formValues(event.currentTarget);
    const status = event.nativeEvent.submitter.value; // which button was pressed
    setSaved(false);
    action.run(async () => {
      await api(`/submissions/${id}/review`, {
        method: 'PATCH',
        body: { status, feedback, submittedAt: submission.submittedAt },
      });
      setSaved(true);
      reload();
    });
  }

  return (
    <>
      <Link to="/submissions">← Reviews</Link>
      <section className="card">
        <span className="topic">{submission.assignment?.topic}</span>
        <h1>{submission.assignment?.title}</h1>
        <p>
          By <Link to={`/interns/${submission.intern?._id}`}>{submission.intern?.name}</Link>{' '}
          <StatusBadge status={submission.status} />
        </p>
        <details>
          <summary>Assignment instructions</summary>
          <p className="pre">{submission.assignment?.description}</p>
        </details>
        <h2>Submitted work</h2>
        <Work submission={submission} />
      </section>
      <form className="card form" onSubmit={review} key={submission.submittedAt}>
        <h2>Your review</h2>
        <label>
          Feedback (required if asking for changes)
          <textarea name="feedback" rows={4} defaultValue={submission.feedback} maxLength={3000} />
        </label>
        <ErrorText>{action.error}</ErrorText>
        {saved && <p className="success">Review saved. The intern can see it now.</p>}
        <div className="actions">
          <button value="approved" disabled={action.busy}>
            Approve
          </button>
          <button value="needs_changes" className="warn" disabled={action.busy}>
            Ask for changes
          </button>
        </div>
      </form>
    </>
  );
}
