// The top bar that stays on every page after login.
import { motion } from 'motion/react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import Avatar from './Avatar.jsx';

export default function Layout() {
  const { user, logout } = useAuth();
  const links =
    user.role === 'admin'
      ? [
          ['/', 'Dashboard'],
          ['/interns', 'Interns'],
          ['/assignments', 'Assignments'],
          ['/submissions', 'Reviews'],
          ['/attendance', 'Attendance'],
          ['/resources', 'Resources'],
          ['/announcements', 'Announcements'],
        ]
      : [
          ['/', 'My work'],
          ['/attendance', 'Attendance'],
          ['/resources', 'Resources'],
          ['/announcements', 'Announcements'],
        ];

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
          <Avatar person={user} />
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
        <Outlet />
      </main>
      <footer>
        <strong>DHARA</strong>, an initiative of Anita Humanitarian Foundation
        <br />
        Restoring Nature. Measuring Impact. Empowering People.
      </footer>
    </>
  );
}
