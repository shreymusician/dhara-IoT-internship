import { useEffect, useId, useRef, useState } from 'react';

// Form boxes shared by the intern sign-up form and the mentor invitation form.
export const Optional = () => <span className="optional">(optional)</span>;

// A consistent app-style dropdown instead of the browser's native mobile picker.
export function Select({ label, name, options, required = false, value, onChange, defaultValue = '' }) {
  const id = useId();
  const root = useRef(null);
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
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeWithEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeWithEscape);
    };
  }, [open]);

  function choose(option) {
    if (!onChange) setInternalValue(option);
    onChange?.({ target: { name, value: option } });
    setOpen(false);
  }

  return (
    <label className="custom-select" ref={root}>
      <span>
        {label} {!required && <Optional />}
      </span>
      <select className="custom-select-native" name={name} required={required} value={selected} onChange={() => {}} aria-hidden="true" tabIndex={-1}>
        <option value="" disabled={required}>
          {required ? 'Choose one' : 'Not selected'}
        </option>
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
      <button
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
          <button type="button" className="custom-select-backdrop" aria-label="Close dropdown" onClick={() => setOpen(false)} />
          <ul id={id} className="custom-select-options" role="listbox" aria-label={label}>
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
    </label>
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

function limitPhoneDigits(value) {
  let digits = 0;
  return [...value].reduce((result, char) => {
    if (/\d/.test(char)) {
      if (digits < 10) {
        digits += 1;
        return result + char;
      }
      return result;
    }
    return result;
  }, '');
}

export function PhoneInput({ label = 'Phone number', defaultValue = '', ...props }) {
  const [phone, setPhone] = useState(() => {
    const digits = String(defaultValue).replace(/\D/g, '');
    const nationalNumber = String(defaultValue).trim().startsWith('+91') && digits.length === 12 ? digits.slice(2) : digits;
    return limitPhoneDigits(nationalNumber);
  });

  return (
    <label>
      <span>{label}</span>
      <input
        {...props}
        type="tel"
        inputMode="numeric"
        autoComplete="tel"
        maxLength={10}
        pattern="[0-9]{10}"
        title="Enter a 10-digit phone number"
        value={phone}
        onChange={(event) => setPhone(limitPhoneDigits(event.target.value))}
      />
    </label>
  );
}
