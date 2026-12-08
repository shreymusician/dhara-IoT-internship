// The centred card used by the login and sign-up screens.
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

// "compact" shows a smaller logo, for long forms. Other props go to the form.
export default function AuthCard({ title, children, wide = false, compact = false, ...form }) {
  return (
    <div className="center">
      <form className={`card form auth${wide ? ' wide' : ''}${compact ? ' compact' : ''}`} {...form}>
        <Link to="/" className="back">
          <ArrowLeft size={16} className="ico" aria-hidden="true" /> Back to home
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
