// The centred card used by the login and sign-up screens.
import { Link } from 'react-router-dom';

export default function AuthCard({ title, children, onSubmit, wide = false }) {
  return (
    <div className="center">
      <form className={`card form auth${wide ? ' wide' : ''}`} onSubmit={onSubmit}>
        <Link to="/" className="back">
          <span aria-hidden="true">←</span> Back to home
        </Link>
        <Link to="/" aria-label="DHARA home page">
          <img src="/logo.png" alt="DHARA" />
        </Link>
        <h1>{title}</h1>
        {children}
      </form>
    </div>
  );
}
