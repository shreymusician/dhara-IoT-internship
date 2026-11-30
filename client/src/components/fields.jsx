import { useEffect, useId, useRef, useState } from 'react';

// Form boxes shared by the intern sign-up form and the mentor invitation form.
export const Optional = () => <span className="optional">(optional)</span>;

// A consistent app-style dropdown instead of the browser's native mobile picker.
export function Select({ label, name, options, required = false, value, onChange, defaultValue = '' }) {
  const id = useId();
  const root = useRef(null);
  const trigger = useRef(null);
  const native = useRef(null);
  const [open, setOpen] = useState(false);
  const [internalValue, setInternalValue] = useState(defaultValue);
  const selected = onChange ? value ?? '' : internalValue;
  const selectedLabel = selected || (required ? 'Choose one' : 'Not selected');

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event) => {
      if (!root.current?.contains(event.target)) setOpen(false);
    };
    const closeWithEscape = (event) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeWithEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeWithEscape);
    };
  }, [open]);

  // When the list opens, the keyboard starts on the chosen (or first) option.
  useEffect(() => {
    if (!open) return;
    const list = root.current.querySelector('[role="listbox"]');
    (list.querySelector('.selected') ?? list.querySelector('button')).focus({ preventScroll: true });
  }, [open]);

  // Passed on as a real "change" event, so the surrounding form notices it too.
  function choose(option) {
    native.current.value = option;
    native.current.dispatchEvent(new Event('change', { bubbles: true }));
    setOpen(false);
    trigger.current.focus();
  }

  function moveWithArrows(event) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const buttons = [...event.currentTarget.querySelectorAll('button')];
    const step = event.key === 'ArrowDown' ? 1 : -1;
    const next = buttons.indexOf(document.activeElement) + step;
    buttons[(next + buttons.length) % buttons.length].focus();
  }

  return (
    // Not a <label>: tapping inside one would also act on the hidden list.
    <div
      className="custom-select"
      ref={root}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <span id={`${id}-label`}>
        {label} {!required && <Optional />}
      </span>
      {/* Holds the value for the form and for the "required" check. */}
      <select
        ref={native}
        className="custom-select-native"
        name={name}
        required={required}
        value={selected}
        onChange={(event) => {
          if (onChange) onChange(event);
          else setInternalValue(event.target.value);
        }}
        aria-hidden="true"
        tabIndex={-1}
      >
        <option value="" disabled={required}>
          {required ? 'Choose one' : 'Not selected'}
        </option>
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
      <button
        ref={trigger}
        id={`${id}-button`}
        aria-labelledby={`${id}-label ${id}-button`}
        type="button"
        className={`custom-select-trigger ${open ? 'open' : ''} ${selected ? '' : 'placeholder'}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span>{selectedLabel}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m7 10 5 5 5-5" />
        </svg>
      </button>
      {open && (
        <>
          <button type="button" className="custom-select-backdrop" tabIndex={-1} aria-label="Close dropdown" onClick={() => setOpen(false)} />
          <ul id={id} className="custom-select-options" role="listbox" aria-label={label} onKeyDown={moveWithArrows}>
            {!required && (
              <li role="option" aria-selected={!selected}>
                <button type="button" className={!selected ? 'selected' : ''} onClick={() => choose('')}>
                  Not selected
                </button>
              </li>
            )}
            {options.map((option) => (
              <li role="option" aria-selected={selected === option} key={option}>
                <button type="button" className={selected === option ? 'selected' : ''} onClick={() => choose(option)}>
                  {option}
                  {selected === option && (
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="m5 12 4 4L19 7" />
                    </svg>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export function Input({ label, optional = false, ...props }) {
  return (
    <label>
      <span>
        {label} {optional && <Optional />}
      </span>
      <input required={!optional} {...props} />
    </label>
  );
}

// Keeps 10 digits. A pasted or auto-filled "+91 98765 43210" or "098765 43210"
// loses its prefix first, so the wrong digits are never cut off.
function tenDigits(value) {
  const text = String(value).trim();
  let digits = text.replace(/\D/g, '');
  if (digits.length > 10 && (text.startsWith('+91') || (digits.length === 12 && digits.startsWith('91')))) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  return digits.slice(0, 10);
}

export function PhoneInput({ label = 'Phone number', defaultValue = '', ...props }) {
  const [phone, setPhone] = useState(() => tenDigits(defaultValue));

  return (
    <label>
      <span>{label}</span>
      <input
        {...props}
        type="tel"
        inputMode="numeric"
        autoComplete="tel"
        pattern="[0-9]{10}"
        title="Enter a 10-digit phone number"
        value={phone}
        onChange={(event) => setPhone(tenDigits(event.target.value))}
      />
    </label>
  );
}
