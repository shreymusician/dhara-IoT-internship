// The top bar that stays on every page after login.
import { motion } from 'motion/react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth.jsx';

export default function Layout() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const links =
    user.role === 'admin'
      ? [
          ['/', 'Dashboard'],
          ['/interns', 'Interns'],
          ['/assignments', 'Assignments'],
          ['/submissions', 'Reviews'],
        ]
      : [['/', 'My work']];

  return (
    <>
      <header className="topbar">
        <img src="/logo.png" alt="DHARA" className="brand" />
        <nav>
          {links.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'}>
              {({ isActive }) => (
                <>
                  {/* The dark pill slides to whichever tab is active */}
                  {isActive && <motion.span layoutId="nav-pill" className="pill" />}
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="who">
          <span>
            {user.name} <small>({user.role === 'admin' ? 'Mentor' : 'Intern'})</small>
          </span>
          <NavLink to="/password">Password</NavLink>
          <button className="ghost" onClick={logout}>
            Log out
          </button>
        </div>
      </header>
      <main>
        {/* Changing the key replays the entrance animation on every new page */}
        <motion.div
          key={pathname}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: 'easeOut' }}
        >
          <Outlet />
        </motion.div>
      </main>
      <footer>
        <strong>DHARA</strong>, an initiative of Anita Humanitarian Foundation
        <br />
        Restoring Nature. Measuring Impact. Empowering People.
      </footer>
    </>
  );
}
