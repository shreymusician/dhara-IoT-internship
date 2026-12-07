// A wall-style rocker switch built on a real checkbox (role="switch"), so keyboards and
// screen readers treat it as an on/off setting. The look is in rocker.css.
import { useId } from 'react';
import './rocker.css';

export default function RockerSwitch({ label, checked, onChange, state, compact = false }) {
  const id = useId();
  return (
    <label className={compact ? 'rocker compact' : 'rocker'} htmlFor={id} title={label}>
      <input id={id} type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="rocker-body" aria-hidden="true">
        <span className="rocker-cap">
          <b>I</b>
          <b>O</b>
        </span>
      </span>
      <span className="rocker-text">
        {label}
        {state && <small>{state}</small>}
      </span>
    </label>
  );
}
