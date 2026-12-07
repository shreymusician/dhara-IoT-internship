// Cloudflare Turnstile: the "are you a person?" box shown on sign-up and log-in.
// It only appears when the server has keys for it (server/.env); otherwise nothing shows.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApi } from '../api.js';

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading;

function loadScript() {
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = SCRIPT;
    tag.async = true;
    tag.onload = resolve;
    tag.onerror = () => {
      loading = undefined; // allow another try
      reject(new Error('The security check could not load. Check your connection and reload the page.'));
    };
    document.head.append(tag);
  });
  return loading;
}

// const human = useHumanCheck();
//   <form>… {human.box} …</form>
//   human.check() before sending (throws a friendly message), human.token in the request,
//   human.reset() after the request, because each token works only once.
export function useHumanCheck() {
  const config = useApi('/human-check', { live: false });
  const siteKey = config.data?.siteKey ?? '';
  const [token, setToken] = useState('');
  const [problem, setProblem] = useState('');
  const node = useRef(null);
  const widget = useRef(null);

  useEffect(() => {
    if (!siteKey) return undefined;
    let gone = false;
    loadScript()
      .then(() => {
        if (gone || !node.current) return;
        widget.current = window.turnstile.render(node.current, {
          sitekey: siteKey,
          callback: (value) => {
            setToken(value);
            setProblem('');
          },
          // Tokens run out after a few minutes; Cloudflare then asks again by itself.
          'expired-callback': () => setToken(''),
          'error-callback': () => setToken(''),
        });
      })
      .catch((error) => setProblem(error.message));
    return () => {
      gone = true;
      if (widget.current !== null) window.turnstile?.remove(widget.current);
      widget.current = null;
    };
  }, [siteKey]);

  const reset = useCallback(() => {
    setToken('');
    if (widget.current !== null) window.turnstile?.reset(widget.current);
  }, []);

  return {
    token,
    reset,
    // Throws when the box is showing but has not been completed yet.
    check() {
      if (siteKey && !token) throw new Error(problem || 'Please complete the security check first.');
    },
    box: siteKey ? (
      <div className="human-check">
        <div ref={node} />
        {problem && <p className="error">{problem}</p>}
      </div>
    ) : null,
  };
}
