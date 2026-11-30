// A password box with an eye button to show or hide what was typed.
import { useId, useState } from 'react';

// An open eye means "show it"; a crossed-out eye means "hide it".
const Eye = ({ crossed }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
    {crossed && <path d="M4 4l16 16" />}
  </svg>
);

export default function PasswordField({ label, ...props }) {
  const id = useId();
  const [visible, setVisible] = useState(false);

  return (
    <div className="password-field">
      <label htmlFor={id}>{label}</label>
      <div className="password-box">
        <input
          {...props}
          id={id}
          type={visible ? 'text' : 'password'}
          // Stops phones from changing what you type while it is visible.
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck="false"
          required
        />
        <button
          type="button"
          aria-controls={id}
          // The icon has no words, so this is what screen readers (and hovering) say.
          aria-label={`${visible ? 'Hide' : 'Show'} ${label}`}
          title={visible ? 'Hide password' : 'Show password'}
          onClick={() => setVisible((v) => !v)}
        >
          <Eye crossed={visible} />
        </button>
      </div>
    </div>
  );
}
