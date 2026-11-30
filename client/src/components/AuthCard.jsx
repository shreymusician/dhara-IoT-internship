// The centred card used by the login and sign-up screens.
import { Link } from 'react-router-dom';

export default function AuthCard({ title, children, onSubmit }) {
  return (
    <div className="center">
      <form className="card form auth" onSubmit={onSubmit}>
        <Link to="/" aria-label="Back to the home page">
          <img src="/logo.png" alt="DHARA" />
        </Link>
        <h1>{title}</h1>
        {children}
      </form>
    </div>
  );
}
