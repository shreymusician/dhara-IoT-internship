// "My account": everyone edits their own photo, name, email, details and password.
import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { api, useApi } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useAssistant } from '../components/AIAssistant.jsx';
import { photoUrl } from '../components/Avatar.jsx';
import PasswordField from '../components/PasswordField.jsx';
import PersonalDetails, { readPersonalDetails } from '../components/PersonalDetails.jsx';
import PhotoPicker from '../components/PhotoPicker.jsx';
import { ErrorText, Loading, PageHead, formValues, useAction } from '../components/ui.jsx';
import ChangePassword from './ChangePassword.jsx';

function DetailsForm({ saved: account, options }) {
  const { user, setUser } = useAuth();
  const [email, setEmail] = useState(user.email);
  // undefined = keep the current photo, null = remove it, text = a new one
  const [photo, setPhoto] = useState(undefined);
  const [done, setDone] = useState(false);
  const [readingPhoto, setReadingPhoto] = useState(false);
  const action = useAction();

  // The Cohort Admin has no sign-up details; interns and mentors do.
  const hasDetails = user.role !== 'admin';
  const needsConsent = hasDetails && !account.profile?.consentAt;
  const emailChanged = email.trim().toLowerCase() !== user.email;
  const shownPhoto = photo === undefined ? (user.hasPhoto ? photoUrl(user) : '') : (photo ?? '');

  function save(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = formValues(form);
    setDone(false);
    action.run(async () => {
      const data = await api('/auth/profile', {
        method: 'PATCH',
        body: {
          name: values.name,
          email,
          currentPassword: values.currentPassword,
          photo,
          details: hasDetails ? readPersonalDetails(form, user.role, options) : undefined,
          consent: values.consent === 'on',
        },
      });
      setUser(data.user);
      setEmail(data.user.email);
      setPhoto(undefined);
      setDone(true);
    });
  }

  return (
    // "onChange" hides the "Saved" message as soon as something is edited again.
    <form className="card form" onSubmit={save} onChange={() => setDone(false)}>
      <h2>Your details</h2>
      {user.role === 'intern' && (
        <p className="muted small">
          Your mentors can see when you log in and out of this app, and whether you are online.
        </p>
      )}
      {user.role === 'mentor' && (
        <p className="muted small">The Cohort Admin and other mentors can see whether you are online.</p>
      )}
      <PhotoPicker src={shownPhoto} onChange={setPhoto} onRemove={() => setPhoto(null)} onBusy={setReadingPhoto} />
      <label>
        Full name
        <input name="name" defaultValue={user.name} maxLength={100} autoComplete="name" required />
      </label>
      <label>
        Email address (used to log in)
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
      </label>
      {emailChanged && (
        <PasswordField
          label="Current password (to change the email)"
          name="currentPassword"
          autoComplete="current-password"
        />
      )}
      {hasDetails && <PersonalDetails role={user.role} profile={account.profile} options={options} />}
      {needsConsent && (
        <label className="check consent">
          <input type="checkbox" name="consent" required />
          <span>
            I agree that DHARA may store these details to run the internship, where its staff can see them. If I am under
            18, my parent or guardian has given permission.
          </span>
        </label>
      )}
      <ErrorText>{action.error}</ErrorText>
      {done && (
        <p className="success" role="status">
          Saved.
        </p>
      )}
      <button className="btn-save" disabled={action.busy || readingPhoto}>{action.busy ? 'Saving…' : 'Save details'}</button>
    </form>
  );
}

export default function Account() {
  const assistant = useAssistant();
  const account = useApi('/auth/profile', { live: false });
  const options = useApi('/signup-options', { live: false });
  if (!account.data || !options.data) return <Loading error={account.error || options.error} />;

  return (
    <div className="settings">
      <PageHead title="My account" text="Your photo, details and password." />
      <DetailsForm saved={account.data.user} options={options.data} />
      <ChangePassword />
      <section className="card">
        <h2>DHARA AI</h2>
        <p>
          Your AI keys are kept in <button type="button" className="link-button" onClick={() => assistant.open('setup')}>
            DHARA AI <ArrowRight size={14} className="ico" aria-hidden="true" /> Setup
          </button>.
        </p>
      </section>
    </div>
  );
}
