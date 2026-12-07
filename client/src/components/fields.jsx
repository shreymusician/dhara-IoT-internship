import { Fragment, useEffect, useId, useRef, useState } from 'react';

// Form boxes shared by the intern sign-up form and the mentor invitation form.
export const Optional = () => <span className="optional">(optional)</span>;

// Options may be plain text, { value, label }, or { group, options: [...] } for headed sections.
function flatten(options, group = '') {
  return options.flatMap((option) => {
    if (typeof option === 'string') return [{ value: option, label: option, group }];
    if (option.options) return flatten(option.options, option.group);
    return [{ value: String(option.value), label: option.label, group }];
  });
}

// An app-style dropdown used everywhere instead of the browser's own picker (which on a
// phone opens a system sheet). A hidden real <select> still holds the value for the form.
//   required     must choose one; "placeholder" shows until then
//   emptyLabel   adds a choosable "no choice" row, such as "All batches"
//   hideOptional leaves out the "(optional)" tag, e.g. for filters
export function Select({
  label, name, options, required = false, value, onChange, defaultValue = '', placeholder, emptyLabel, hideOptional = false,
}) {
  const id = useId();
  const root = useRef(null);
  const trigger = useRef(null);
  const native = useRef(null);
  const [open, setOpen] = useState(false);
  const [missing, setMissing] = useState(false);
  const [internalValue, setInternalValue] = useState(String(defaultValue));
  const items = flatten(options);
  const selected = String(onChange ? value ?? '' : internalValue);
  const emptyText = required ? placeholder ?? 'Choose one' : emptyLabel ?? 'Not selected';
  const selectedLabel = items.find((item) => item.value === selected)?.label ?? emptyText;
  const muted = !selected && (required || !emptyLabel);

  // A form that is reset (after saving, say) should empty its dropdowns too.
  useEffect(() => {
    const form = native.current?.form;
    if (!form || onChange) return undefined;
    const reset = () => setInternalValue(String(defaultValue));
    form.addEventListener('reset', reset);
    return () => form.removeEventListener('reset', reset);
  }, [onChange, defaultValue]);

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
    setMissing(false);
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
        {label} {!required && !hideOptional && <Optional />}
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
        // The hidden box cannot show the browser's message, so we show our own at the visible one.
        onInvalid={(event) => {
          event.preventDefault();
          setMissing(true);
          trigger.current.focus();
        }}
      >
        <option value="" disabled={required}>
          {emptyText}
        </option>
        {items.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </select>
      <button
        ref={trigger}
        id={`${id}-button`}
        aria-labelledby={`${id}-label ${id}-button`}
        type="button"
        className={`custom-select-trigger ${open ? 'open' : ''} ${muted ? 'placeholder' : ''}`}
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
      {missing && (
        <span className="custom-select-error" role="alert">
          Please choose one.
        </span>
      )}
      {open && (
        <>
          <button type="button" className="custom-select-backdrop" tabIndex={-1} aria-label="Close dropdown" onClick={() => setOpen(false)} />
          <ul id={id} className="custom-select-options" role="listbox" aria-label={label} onKeyDown={moveWithArrows}>
            {!required && (
              <li role="option" aria-selected={!selected}>
                <button type="button" className={!selected ? 'selected' : ''} onClick={() => choose('')}>
                  {emptyText}
                  {!selected && <Tick />}
                </button>
              </li>
            )}
            {items.map((item, index) => (
              <Fragment key={item.value}>
                {item.group && item.group !== items[index - 1]?.group && (
                  <li role="presentation" className="custom-select-group">
                    {item.group}
                  </li>
                )}
                <li role="option" aria-selected={selected === item.value}>
                  <button type="button" className={selected === item.value ? 'selected' : ''} onClick={() => choose(item.value)}>
                    {item.label}
                    {selected === item.value && <Tick />}
                  </button>
                </li>
              </Fragment>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

const Tick = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="m5 12 4 4L19 7" />
  </svg>
);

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
