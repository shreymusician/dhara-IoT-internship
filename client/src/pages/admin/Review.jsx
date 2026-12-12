import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { api, useApi } from '../../api.js';
import Attachments from '../../components/Attachments.jsx';
import Work from '../../components/Work.jsx';
import { ErrorText, Loading, StatusBadge, formValues, useAction } from '../../components/ui.jsx';

export default function Review() {
  const { id } = useParams();
  const { data, error, reload } = useApi(`/submissions/${id}`);
  const [saved, setSaved] = useState(false);
  // Which version of the work the reviewer has been told about.
  const [seen, setSeen] = useState(null);
  const action = useAction();

  if (!data) return <Loading error={error} />;
  const { submission, files } = data;
  const version = `${id} ${submission.submittedAt}`;
  if (!seen?.startsWith(`${id} `)) setSeen(version);
  const resubmitted = Boolean(seen?.startsWith(`${id} `)) && seen !== version;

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
      <Link to="/submissions" className="back"><ArrowLeft size={16} className="ico" aria-hidden="true" /> Reviews</Link>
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
      <Attachments base={`/assignments/${submission.assignment?._id}/submission`} files={files} title="Files handed in" />
      <form className="card form" onSubmit={review} key={id}>
        <h2>Your review</h2>
        {resubmitted && (
          <div className="notice" role="status">
            <p>The intern just sent a new version. It is shown above.</p>
            <button type="button" className="ghost" onClick={() => setSeen(version)}>
              I have read it
            </button>
          </div>
        )}
        <label>
          Feedback (required if asking for changes)
          <textarea name="feedback" rows={4} defaultValue={submission.feedback} maxLength={3000} />
        </label>
        <ErrorText>{action.error}</ErrorText>
        {saved && <p className="success">Review saved. The intern can see it now.</p>}
        <div className="actions">
          <button className="btn-approve" value="approved" disabled={action.busy || resubmitted}>
            Approve
          </button>
          <button value="needs_changes" className="warn" disabled={action.busy || resubmitted}>
            Ask for changes
          </button>
        </div>
      </form>
    </>
  );
}
