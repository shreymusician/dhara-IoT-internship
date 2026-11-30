// A staff member's own details: photo, name, email and password.
import { useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import PasswordField from '../../components/PasswordField.jsx';
import PhotoPicker from '../../components/PhotoPicker.jsx';
import { photoUrl } from '../../components/Avatar.jsx';
import { ErrorText, formValues, useAction } from '../../components/ui.jsx';
import ChangePassword from '../ChangePassword.jsx';

export default function Account() {
  const { user, setUser } = useAuth();
  const [email, setEmail] = useState(user.email);
  // undefined = keep the current photo, null = remove it, text = a new one
  const [photo, setPhoto] = useState(undefined);
  const [saved, setSaved] = useState(false);
  const [readingPhoto, setReadingPhoto] = useState(false);
  const action = useAction();

  const emailChanged = email.trim().toLowerCase() !== user.email;
  const shownPhoto = photo === undefined ? (user.hasPhoto ? photoUrl(user) : '') : (photo ?? '');

  function save(event) {
    event.preventDefault();
    const { name, currentPassword } = formValues(event.currentTarget);
    setSaved(false);
    action.run(async () => {
      const data = await api('/auth/profile', {
        method: 'PATCH',
        body: { name, email, currentPassword, photo },
      });
      setUser(data.user);
      setEmail(data.user.email);
      setPhoto(undefined);
      setSaved(true);
    });
  }

  return (
    <>
      <form className="card form auth" onSubmit={save}>
        <h1>My account</h1>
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
        <ErrorText>{action.error}</ErrorText>
        {saved && (
          <p className="success" role="status">
            Saved.
          </p>
        )}
        <button disabled={action.busy || readingPhoto}>{action.busy ? 'Saving…' : 'Save details'}</button>
      </form>
      <ChangePassword />
    </>
  );
}
