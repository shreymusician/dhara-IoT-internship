// Five-star rating: a picker (real radio buttons, so the keyboard and screen readers work)
// and a read-only row for showing a rating.
import { useId, useState } from 'react';
import { Star } from 'lucide-react';
import './stars.css';

const WORDS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

export function StarPicker({ value, onChange, label = 'Your rating' }) {
  const name = useId();
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <fieldset className="stars-picker">
      <legend>{label}</legend>
      <div className="stars-row" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className={n <= shown ? 'on' : ''} onMouseEnter={() => setHover(n)}>
            <input type="radio" name={name} value={n} checked={value === n} onChange={() => onChange(n)} />
            <Star size={34} strokeWidth={1.8} aria-hidden="true" />
            <span className="visually-hidden">
              {n} {n === 1 ? 'star' : 'stars'}, {WORDS[n]}
            </span>
          </label>
        ))}
      </div>
      <p className="small muted stars-word" aria-live="polite">{shown ? WORDS[shown] : 'Tap a star'}</p>
    </fieldset>
  );
}

export function Stars({ value, size = 16 }) {
  return (
    <span className="stars-read" role="img" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={size} strokeWidth={1.8} className={n <= Math.round(value) ? 'on' : ''} aria-hidden="true" />
      ))}
    </span>
  );
}
