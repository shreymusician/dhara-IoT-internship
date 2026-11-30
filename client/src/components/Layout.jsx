// The top bar that stays on every page after login.
// Wide screens show the menu as tabs; phones show a ☰ button that opens a left panel.
import { useEffect, useRef } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { ROLE_LABELS, isCohortAdmin, isStaff } from '../roles.js';
import Avatar from './Avatar.jsx';
import SideMenu from './SideMenu.jsx';
import './menu.css';

export default function Layout() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const menu = useRef(null);

  const links = isStaff(user)
    ? [
        ['/', 'Dashboard'],
        // Only the Cohort Admin manages mentors.
        ...(isCohortAdmin(user) ? [['/mentors', 'Mentors']] : []),
        ['/interns', 'Interns'],
        ['/quiz', 'Dhara Quiz'],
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
  // Everyone edits their own details and password here.
  const accountLink = ['/account', 'My account'];

  // Close the panel after moving to another page.
  useEffect(() => menu.current?.close(), [pathname]);

  const navLinks = (list) =>
    list.map(([to, label]) => (
      <NavLink key={to} to={to} end={to === '/'} onClick={() => menu.current?.close()}>
        {label}
      </NavLink>
    ));

  return (
    <>
      <header className="topbar app">
        <button
          type="button"
          className="menu-button"
          aria-label="Open menu"
          aria-haspopup="dialog"
          onClick={() => menu.current.showModal()}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <img src="/logo.png" alt="DHARA" className="brand" />
        <nav>{navLinks(links)}</nav>
        <div className="who">
          <Link to="/account" className="avatar-link" aria-label="My account" title="My account">
            <Avatar person={user} />
          </Link>
          <span className="who-name">
            {user.name} <small>({ROLE_LABELS[user.role]})</small>
          </span>
          {navLinks([accountLink])}
          <button className="ghost" onClick={logout}>
            Log out
          </button>
        </div>
      </header>
      <SideMenu ref={menu} user={user} onLogout={logout}>
        {navLinks([...links, accountLink])}
      </SideMenu>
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
