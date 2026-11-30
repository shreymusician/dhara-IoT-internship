// Form boxes shared by the intern sign-up form and the mentor invitation form.
export const Optional = () => <span className="optional">(optional)</span>;

// A dropdown that starts empty.
export function Select({ label, name, options, required = false, value, onChange, defaultValue = '' }) {
  return (
    <label>
      <span>
        {label} {!required && <Optional />}
      </span>
      <select name={name} required={required} {...(onChange ? { value, onChange } : { defaultValue })}>
        <option value="" disabled={required}>
          {required ? 'Choose one' : 'Not selected'}
        </option>
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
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
