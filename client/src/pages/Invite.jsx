// The temporary page behind a mentor invitation link: /invite#<secret>
// The secret sits after "#", so it is never written into server logs.
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api, useApi } from '../api.js';
import { useAuth } from '../auth.jsx';
import AuthCard from '../components/AuthCard.jsx';
import PasswordField from '../components/PasswordField.jsx';
import PhotoPicker from '../components/PhotoPicker.jsx';
import PlaceFields from '../components/PlaceFields.jsx';
import { Input, Optional, PhoneInput, Select } from '../components/fields.jsx';
import { ErrorText, Loading, formValues, useAction } from '../components/ui.jsx';

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export default function Invite() {
  const { user, setUser, logout } = useAuth();
  const token = useLocation().hash.slice(1);
  const navigate = useNavigate();
  const options = useApi('/signup-options', { live: false });
  const { busy, error, run } = useAction();
  const [photo, setPhoto] = useState('');
  const [readingPhoto, setReadingPhoto] = useState(false);
  // The moment the link stops working (null until the server has accepted this device).
  const [deadline, setDeadline] = useState(null);
  const [left, setLeft] = useState(0);
  const [problem, setProblem] = useState('');
  const opened = useRef('');

  // Tell the server this device is opening the link. This happens once per link.
  useEffect(() => {
    if (user || !token || opened.current === token) return;
    opened.current = token;
    setProblem('');
    api('/invites/open', { method: 'POST', body: { token } })
      .then((data) => {
        setLeft(data.secondsLeft);
        setDeadline(Date.now() + data.secondsLeft * 1000);
      })
      .catch((e) => setProblem(e.message));
  }, [token, user]);

  // Count down to the expiry time.
  useEffect(() => {
    if (!deadline) return undefined;
    const timer = setInterval(() => setLeft(Math.max(0, Math.round((deadline - Date.now()) / 1000))), 1000);
    return () => clearInterval(timer);
  }, [deadline]);

  function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const { repeat, consent, ...values } = formValues(form);
    run(async () => {
      if (values.password !== repeat) throw new Error('The two passwords do not match.');
      const data = await api('/invites/accept', {
        method: 'POST',
        body: {
          ...values,
          token,
          photo,
          interests: new FormData(form).getAll('interests'),
          consent: consent === 'on',
        },
      });
      setUser(data.user);
      navigate('/', { replace: true });
    });
  }

  if (user) {
    return (
      <AuthCard title="You are already logged in">
        <p>This invitation is for someone new. Log out first if it is meant for you on this device.</p>
        <button type="button" onClick={logout}>
          Log out
        </button>
      </AuthCard>
    );
  }

  const expired = deadline !== null && left <= 0;
  if (!token || problem || expired) {
    return (
      <AuthCard title="Invitation not available">
        <p role="alert">
          {expired ? 'This invitation has expired. Ask for a new link.' : problem || 'This invitation link is incomplete.'}
        </p>
      </AuthCard>
    );
  }

  if (deadline === null || !options.data) {
    return (
      <AuthCard title="Mentor invitation">
        <Loading error={options.error} />
      </AuthCard>
    );
  }

  const { genders, topics } = options.data;
  const today = new Date().toLocaleDateString('en-CA');

  return (
    <AuthCard title="Join as a mentor" onSubmit={submit} wide>
      <p className="muted">IoT and Embedded Systems Internship</p>
      <p className={left <= 60 ? 'timer ending' : 'timer'}>
        This link closes in <strong>{clock(left)}</strong>
      </p>
      <h2 className="form-section">About you</h2>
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
      <h2 className="form-section">Work and expertise</h2>
      <div className="row">
        <Input label="Company or institution" name="organisation" optional maxLength={120} />
        <Input label="Job role" name="jobRole" optional maxLength={120} />
      </div>
      <fieldset>
        <legend>
          Areas of expertise <Optional />
        </legend>
        {topics.map((topic) => (
          <label className="check" key={topic}>
            <input type="checkbox" name="interests" value={topic} />
            {topic}
          </label>
        ))}
      </fieldset>
      <h2 className="form-section">Create your password</h2>
      <div className="row">
        <PasswordField label="Password (10+ characters)" name="password" autoComplete="new-password" minLength={10} />
        <PasswordField label="Repeat password" name="repeat" autoComplete="new-password" minLength={10} />
      </div>
      <label className="check consent">
        <input type="checkbox" name="consent" required />
        <span>I agree that DHARA may store these details to run the internship, where the Cohort Admin can see them.</span>
      </label>
      <ErrorText>{error}</ErrorText>
      <button disabled={busy || readingPhoto}>{busy ? 'Creating…' : 'Create mentor account'}</button>
    </AuthCard>
  );
}
