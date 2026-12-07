// The left panel used on phones. A <dialog> keeps keyboard focus inside while
// open and closes with the Escape key (or the phone's back gesture in many browsers).
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ROLE_LABELS } from '../roles.js';
import Avatar from './Avatar.jsx';
import ThemeSwitch from './ThemeSwitch.jsx';

export default function SideMenu({ ref, user, onLogout, children }) {
  // If the screen becomes wide (phone turned sideways), the tabs take over.
  useEffect(() => {
    const wide = window.matchMedia('(min-width: 1180px)');
    const close = () => wide.matches && ref.current?.close();
    wide.addEventListener('change', close);
    return () => wide.removeEventListener('change', close);
  }, [ref]);

  return (
    <dialog
      ref={ref}
      className="side-menu"
      aria-label="Menu"
      // A tap on the dimmed area outside the panel closes it.
      onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
    >
      <div className="side-panel">
        <div className="side-head">
          <Link to="/account" className="avatar-link" aria-label="My account" onClick={() => ref.current.close()}>
            <Avatar person={user} own />
          </Link>
          <div>
            <strong>{user.name}</strong>
            <span>{ROLE_LABELS[user.role]}</span>
          </div>
          <button type="button" className="side-close" aria-label="Close menu" onClick={() => ref.current.close()}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <nav>{children}</nav>
        <div className="side-theme">
          <ThemeSwitch />
        </div>
        <button type="button" className="ghost" onClick={onLogout}>
          Log out
        </button>
      </div>
    </dialog>
  );
}
