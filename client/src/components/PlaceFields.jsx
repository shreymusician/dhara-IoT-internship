// Pincode, city and state. A full pincode fills in the other two automatically;
// the person can still correct them.
import { useRef, useState } from 'react';
import { api } from '../api.js';

// "initial" fills the boxes with saved answers (used on the account page).
export default function PlaceFields({ initial = {} }) {
  const [pincode, setPincode] = useState(initial.pincode ?? '');
  const [place, setPlace] = useState({ city: initial.city ?? '', state: initial.state ?? '' });
  const [message, setMessage] = useState('');
  const latest = useRef('');
  // True while city and state belong to the pincode (not typed by hand just now),
  // so they are cleared when the pincode changes.
  const filled = useRef(Boolean(initial.pincode));

  async function changePincode(event) {
    const code = event.target.value.replace(/\D/g, '').slice(0, 6);
    setPincode(code);
    latest.current = code;
    // Never leave the previous pincode's city and state behind.
    if (filled.current) {
      filled.current = false;
      setPlace({ city: '', state: '' });
    }
    if (code.length !== 6) return setMessage('');

    setMessage('Looking up your city and state…');
    try {
      const found = await api(`/pincode/${code}`);
      if (latest.current !== code) return; // the person has typed something else since
      filled.current = true;
      setPlace(found);
      setMessage('City and state filled in. You can correct them if needed.');
    } catch (error) {
      if (latest.current === code) setMessage(error.message);
    }
  }

  const type = (name) => (event) => {
    filled.current = false;
    setPlace((current) => ({ ...current, [name]: event.target.value }));
  };

  return (
    <>
      <label>
        Pincode
        <input
          name="pincode"
          inputMode="numeric"
          autoComplete="postal-code"
          pattern="[1-9][0-9]{5}"
          title="A 6-digit pincode"
          value={pincode}
          onChange={changePincode}
          required
        />
      </label>
      <p className="muted small hint" role="status">
        {message}
      </p>
      <div className="row">
        <label>
          City
          <input name="city" value={place.city} onChange={type('city')} maxLength={80} required />
        </label>
        <label>
          State
          <input name="state" value={place.state} onChange={type('state')} maxLength={80} required />
        </label>
      </div>
    </>
  );
}
