// The intern sign-up form. The dropdown choices come from the server
// (server/src/signupOptions.js), so questions are edited in one place.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, useApi } from '../api.js';
import AuthCard from '../components/AuthCard.jsx';
import { ErrorText, Loading, formValues, useAction } from '../components/ui.jsx';
import { smallPhoto } from '../photo.js';

const Optional = () => <span className="optional">(optional)</span>;

// A dropdown that starts empty.
function Select({ label, name, options, required = false, value, onChange }) {
  return (
    <label>
      <span>
        {label} {!required && <Optional />}
      </span>
      <select name={name} required={required} {...(onChange ? { value, onChange } : { defaultValue: '' })}>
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

function Input({ label, optional = false, ...props }) {
  return (
    <label>
      <span>
        {label} {optional && <Optional />}
      </span>
      <input required={!optional} {...props} />
    </label>
  );
}

export default function Signup() {
  const options = useApi('/signup-options');
  const { busy, error, run } = useAction();
  const photoAction = useAction();
  const [photo, setPhoto] = useState('');
  const [status, setStatus] = useState('');
  const [heardFrom, setHeardFrom] = useState('');
  const [sent, setSent] = useState(false);

  function choosePhoto(event) {
    const input = event.currentTarget;
    const file = input.files[0];
    if (!file) return;
    setPhoto('');
    photoAction.run(async () => {
      try {
        setPhoto(await smallPhoto(file));
      } finally {
        input.value = ''; // lets the same file be chosen again
      }
    });
  }

  function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = formValues(form);
    const { repeat, consent, ...body } = values;
    run(async () => {
      if (body.password !== repeat) throw new Error('The two passwords do not match.');
      const fields = options.data.education[status];
      await api('/auth/signup', {
        method: 'POST',
        body: {
          name: body.name,
          email: body.email,
          phone: body.phone,
          gender: body.gender,
          dateOfBirth: body.dateOfBirth,
          city: body.city,
          state: body.state,
          heardFrom: body.heardFrom,
          heardOther: body.heardOther,
          password: body.password,
          photo,
          education: { status, ...Object.fromEntries(fields.map((f) => [f.name, values[`edu-${f.name}`]])) },
          interests: new FormData(form).getAll('interests'),
          consent: consent === 'on',
        },
      });
      setSent(true);
    });
  }

  if (sent) {
    return (
      <AuthCard title="Request sent">
        <p>Your mentor will review it. Once approved, log in with your email and password.</p>
        <p className="muted small">If you already have an account with this email, simply log in.</p>
        <Link to="/login" className="button">
          Go to log in
        </Link>
      </AuthCard>
    );
  }

  if (!options.data) {
    return (
      <AuthCard title="Join the internship">
        <Loading error={options.error} />
      </AuthCard>
    );
  }
  const { genders, education, topics, heardFrom: sources } = options.data;
  const today = new Date().toLocaleDateString('en-CA');

  return (
    <AuthCard title="Join the internship" onSubmit={submit} wide>
      <div className="photo-picker">
        {/* The whole circle is the button: the real file box is hidden inside it */}
        <label className="photo-button">
          <input
            className="visually-hidden"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={choosePhoto}
          />
          {photo ? (
            <img className="avatar large" src={photo} alt="Your chosen profile picture" />
          ) : (
            <span className="avatar large" aria-hidden="true">
              +
            </span>
          )}
          <span>
            {photo ? 'Change photo' : 'Profile image'} <Optional />
          </span>
        </label>
        {photo && (
          <button type="button" className="text-button" onClick={() => setPhoto('')}>
            Remove photo
          </button>
        )}
        <ErrorText>{photoAction.error}</ErrorText>
      </div>

      <Input label="Full name" name="name" autoComplete="name" maxLength={100} />
      <Input label="Email address" type="email" name="email" autoComplete="email" />
      <Input label="Phone number" type="tel" name="phone" autoComplete="tel" maxLength={20} />
      <div className="row">
        <Select label="Gender" name="gender" options={genders} required />
        <Input label="Date of birth" type="date" name="dateOfBirth" autoComplete="bday" max={today} />
      </div>
      <div className="row">
        <Input label="City" name="city" autoComplete="address-level2" maxLength={80} />
        <Input label="State" name="state" autoComplete="address-level1" maxLength={80} />
      </div>

      <Select
        label="Current education status"
        name="status"
        options={Object.keys(education)}
        value={status}
        onChange={(e) => setStatus(e.target.value)}
        required
      />
      {education[status]?.length > 0 && (
        // The key clears old answers when the status changes.
        <div className="follow-up" key={status}>
          {education[status].map((field) =>
            field.options ? (
              <Select
                key={field.name}
                label={field.label}
                name={`edu-${field.name}`}
                options={field.options}
                required={field.required}
              />
            ) : (
              <Input
                key={field.name}
                label={field.label}
                name={`edu-${field.name}`}
                optional={!field.required}
                maxLength={120}
              />
            ),
          )}
        </div>
      )}

      <fieldset>
        <legend>
          Topics of interest <Optional />
        </legend>
        {topics.map((topic) => (
          <label className="check" key={topic}>
            <input type="checkbox" name="interests" value={topic} />
            {topic}
          </label>
        ))}
      </fieldset>

      <Select
        label="How did you hear about the internship?"
        name="heardFrom"
        options={sources}
        value={heardFrom}
        onChange={(e) => setHeardFrom(e.target.value)}
      />
      {heardFrom === 'Other' && <Input label="Please tell us where" name="heardOther" optional maxLength={120} />}

      <div className="row">
        <Input
          label="Password (10+ characters)"
          type="password"
          name="password"
          autoComplete="new-password"
          minLength={10}
        />
        <Input label="Repeat password" type="password" name="repeat" autoComplete="new-password" minLength={10} />
      </div>

      <label className="check consent">
        <input type="checkbox" name="consent" required />
        <span>
          I agree that DHARA may store these details to run the internship, where its mentors can see them. If I am under
          18, my parent or guardian has given permission.
        </span>
      </label>
      <ErrorText>{error}</ErrorText>
      <button disabled={busy || photoAction.busy}>{busy ? 'Sending…' : 'Create account'}</button>
      <p>
        Already joined? <Link to="/login">Log in</Link>
      </p>
    </AuthCard>
  );
}
