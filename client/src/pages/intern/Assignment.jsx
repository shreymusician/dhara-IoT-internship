import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { api, useApi } from '../../api.js';
import Attachments from '../../components/Attachments.jsx';
import Sender from '../../components/Sender.jsx';
import Work from '../../components/Work.jsx';
import { ErrorText, Loading, StatusBadge, dueText, formValues, useAction } from '../../components/ui.jsx';

export default function InternAssignment() {
  const { id } = useParams();
  const { data, error, reload } = useApi(`/assignments/${id}`);
  const [sent, setSent] = useState(false);
  const action = useAction();

  if (!data) return <Loading error={error} />;
  const { assignment, status, submission, files, workFiles } = data;

  function submit(event) {
    event.preventDefault();
    const body = formValues(event.currentTarget);
    setSent(false);
    action.run(async () => {
      await api(`/assignments/${id}/submission`, { method: 'PUT', body });
      setSent(true);
      reload();
    });
  }

  return (
    <>
      <Link to="/" className="back"><ArrowLeft size={16} className="ico" aria-hidden="true" /> My work</Link>
      <section className="card">
        <span className="topic">{assignment.topic}</span>
        <h1>{assignment.title}</h1>
        <p>
          <span className="muted">{dueText(assignment.dueDate)}</span> <StatusBadge status={status} />
        </p>
        <p className="sender-line">
          <Sender person={assignment.sender} prefix="Assigned by" />
        </p>
        <p className="pre">{assignment.description}</p>
      </section>
      <Attachments base={`/assignments/${id}`} files={files} />
      {submission && (
        <section className="card">
          <h2>What you sent</h2>
          <Work submission={submission} />
        </section>
      )}
      <Attachments
        base={`/assignments/${id}/submission`}
        files={workFiles}
        canEdit={status !== 'approved'}
        onChange={reload}
        title="Your files"
        from="your work"
        empty={submission ? 'Add photos, code or a report.' : 'Add photos, code or a report, then press Submit below so your mentor sees them.'}
      />
      {sent && <p className="notice">Sent to your mentor. Nice work!</p>}
      {status !== 'approved' && (
        <form className="card form" onSubmit={submit} key={submission?._id ?? 'new'}>
          <h2>{submission ? 'Update your work' : 'Submit your work'}</h2>
          <label>
            Your answer
            <textarea
              name="answer"
              rows={7}
              defaultValue={submission?.answer}
              maxLength={10000}
              placeholder="What did you build? What did you learn? Where did you get stuck?"
              required
            />
          </label>
          <label>
            Link (optional): GitHub, Wokwi, Drive…
            <input type="url" name="link" defaultValue={submission?.link} placeholder="https://" maxLength={500} />
          </label>
          <ErrorText>{action.error}</ErrorText>
          <button className="btn-send" disabled={action.busy}>{action.busy ? 'Sending…' : submission ? 'Resubmit' : 'Submit'}</button>
        </form>
      )}
    </>
  );
}
