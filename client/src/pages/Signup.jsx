// The intern sign-up form. The dropdown choices come from the server
// (server/src/signupOptions.js), so questions are edited in one place.
import { useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, useApi } from '../api.js';
import AuthCard from '../components/AuthCard.jsx';
import PasswordField from '../components/PasswordField.jsx';
import PhotoPicker from '../components/PhotoPicker.jsx';
import PlaceFields from '../components/PlaceFields.jsx';
import { Input, Optional, PhoneInput, Select } from '../components/fields.jsx';
import { useHumanCheck } from '../components/HumanCheck.jsx';
import { ErrorText, Loading, formValues, useAction } from '../components/ui.jsx';

// The form is shown one step at a time. Every step stays on the page (only hidden),
// so nothing typed is lost when moving between them.
const STEPS = ['About you', 'Education', 'Password'];

export default function Signup() {
  const [step, setStep] = useState(0);
  const panels = useRef([]);
  const panel = (i) => ({ ref: (node) => (panels.current[i] = node), className: 'form-step', hidden: step !== i });

  const options = useApi('/signup-options', { live: false });
  const { busy, error, run } = useAction();
  const human = useHumanCheck();
  const [readingPhoto, setReadingPhoto] = useState(false);
  const [photo, setPhoto] = useState('');
  const [status, setStatus] = useState('');
  const [heardFrom, setHeardFrom] = useState('');
  const [sent, setSent] = useState(false);

  function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    // The browser cannot point at a box in a hidden step, so each step is checked here.
    const invalid = [...panels.current[step].querySelectorAll('input, select, textarea')].find((box) => !box.checkValidity());
    if (invalid) return invalid.reportValidity();
    if (step < STEPS.length - 1) {
      setStep(step + 1);
      window.scrollTo(0, 0);
      return;
    }
    const values = formValues(form);
    const { repeat, consent, ...body } = values;
    run(async () => {
      if (body.password !== repeat) throw new Error('The two passwords do not match.');
      human.check();
      const fields = options.data.education[status];
      try {
        await api('/auth/signup', {
          method: 'POST',
          body: {
            humanToken: human.token,
            name: body.name,
            email: body.email,
            phone: body.phone,
            gender: body.gender,
            dateOfBirth: body.dateOfBirth,
            pincode: body.pincode,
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
      } catch (e) {
        human.reset(); // a check can be used only once
        throw e;
      }
      setSent(true);
    });
  }

  if (sent) {
    return (
      <AuthCard title="Request sent">
        <p>Your mentor will review it. Log in any time with your email and password to check your status.</p>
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
    <AuthCard title="Join the internship" onSubmit={submit} noValidate wide compact>
      <ol className="step-bar">
        {STEPS.map((label, i) => (
          <li key={label} className={i === step ? 'current' : i < step ? 'done' : ''}>
            {/* Earlier steps can be opened again; later ones are reached with "Next". */}
            <button type="button" onClick={() => setStep(i)} disabled={i > step} aria-current={i === step ? 'step' : undefined}>
              <span aria-hidden="true">{i < step ? <Check size={14} strokeWidth={3} /> : i + 1}</span>
              {label}
            </button>
          </li>
        ))}
      </ol>

      <div {...panel(0)}>
        <PhotoPicker src={photo} onChange={setPhoto} onRemove={() => setPhoto('')} onBusy={setReadingPhoto} />

        <Input label="Full name" name="name" autoComplete="name" maxLength={100} />
        <Input label="Email address" type="email" name="email" autoComplete="email" />
        <PhoneInput name="phone" required />
        <div className="row">
          <Select label="Gender" name="gender" options={genders} required />
          <Input label="Date of birth" type="date" name="dateOfBirth" autoComplete="bday" max={today} />
        </div>
        <h2 className="form-section">Where you live</h2>
        <PlaceFields />
      </div>

      <div {...panel(1)}>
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
      </div>

      <div {...panel(2)}>
        <div className="row">
          <PasswordField label="Password (10+ characters)" name="password" autoComplete="new-password" minLength={10} />
          <PasswordField label="Repeat password" name="repeat" autoComplete="new-password" minLength={10} />
        </div>

        <label className="check consent">
          <input type="checkbox" name="consent" required />
          <span>
            I agree that DHARA may store these details to run the internship, where its mentors can see them. If I am
            under 18, my parent or guardian has given permission.
          </span>
        </label>
      </div>

      {human.box}
      <ErrorText>{error}</ErrorText>
      <div className="step-buttons">
        {step > 0 && (
          <button type="button" className="ghost" onClick={() => setStep(step - 1)}>
            Back
          </button>
        )}
        <button disabled={busy || readingPhoto}>
          {step < STEPS.length - 1 ? 'Next' : busy ? 'Sending…' : 'Create account'}
        </button>
      </div>
      <p>
        Already joined? <Link to="/login">Log in</Link>
      </p>
    </AuthCard>
  );
}
