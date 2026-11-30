// A password box with a button to show or hide what was typed.
import { useId, useState } from 'react';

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
        <button type="button" aria-controls={id} aria-pressed={visible} onClick={() => setVisible((v) => !v)}>
          {visible ? 'Hide' : 'Show'}
          <span className="sr-only"> {label}</span>
        </button>
      </div>
    </div>
  );
}
