// Public page: confirms that a certificate code is genuine. Nobody needs to log in.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BadgeCheck, XCircle } from 'lucide-react';
import { api } from '../api.js';
import { Sheet } from './Certificates.jsx';
import './certificates.css';

export default function Verify({ code }) {
  const navigate = useNavigate();
  const [typed, setTyped] = useState(code);
  const [result, setResult] = useState(null);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    setResult(null);
    setProblem('');
    if (!code) return;
    api(`/certificates/verify/${encodeURIComponent(code)}`)
      .then((d) => setResult(d.certificate))
      .catch((e) => setProblem(e.message));
  }, [code]);

  function submit(event) {
    event.preventDefault();
    const clean = typed.trim();
    if (clean) navigate(`/verify/${encodeURIComponent(clean)}`);
  }

  return (
    <main className="verify">
      <h1>Verify a certificate</h1>
      <p>Type the code printed at the bottom of a DHARA certificate to check it is genuine.</p>
      <form className="row" onSubmit={submit}>
        <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="DHARA-XXXX-XXXX-XXXX" aria-label="Certificate code" maxLength={40} />
        <button type="submit" className="btn-save">
          Check
        </button>
      </form>
      {result && (
        <>
          <p className="verify-ok" role="status">
            <BadgeCheck className="ico" aria-hidden="true" /> This certificate is genuine.
          </p>
          <Sheet certificate={result} />
        </>
      )}
      {problem && (
        <p className="verify-bad" role="alert">
          <XCircle className="ico" aria-hidden="true" /> {problem}
        </p>
      )}
    </main>
  );
}
