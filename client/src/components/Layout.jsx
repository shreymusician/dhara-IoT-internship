// The top bar that stays on every page after login.
// Wide screens show the menu as one row of tabs; smaller screens show a ☰ button
// that opens a left panel with the same pages in groups.
import { Fragment, useEffect, useRef } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useApi } from '../api.js';
import { useAuth } from '../auth.jsx';
import { PresenceProvider } from '../presence.jsx';
import { syncPush } from '../push.js';
import { playChime } from '../sound.js';
import { ROLE_LABELS, isCohortAdmin, isStaff } from '../roles.js';
import { AssistantProvider } from './AIAssistant.jsx';
import Avatar from './Avatar.jsx';
import SideMenu from './SideMenu.jsx';
import ThemeSwitch from './ThemeSwitch.jsx';
import './menu.css';

// Pages in the order they are normally used: people first, then work, then updates.
// The third value names the number of things waiting on that page.
function menuFor(user) {
  if (!isStaff(user)) {
    return [
      ['', [['/', 'My work']]],
      ['People', [['/chat', 'Group chat']]],
      ['Updates', [['/agenda', 'Agenda & Meetings'], ['/notifications', 'Notifications', 'unread'], ['/attendance', 'Attendance'], ['/certificates', 'Certificates'], ['/resources', 'Resources']]],
    ];
  }
  return [
    ['', [['/', 'Dashboard']]],
    [
      'People',
      [
        ['/chat', 'Group chat'],
        // Only the Cohort Admin manages mentors.
        ...(isCohortAdmin(user) ? [['/mentors', 'Mentors']] : []),
        ['/interns', 'Interns', 'requests'],
        ['/quiz', 'Dhara Quiz'],
      ],
    ],
    [
      'Work',
      [
        ['/assignments', 'Assignments'],
        ['/submissions', 'Reviews', 'toReview'],
        ['/attendance', 'Attendance'],
        ['/logins', 'Logins'],
      ],
    ],
    ['Updates', [['/agenda', 'Agenda & Meetings'], ['/notifications', 'Notifications', 'unread'], ['/certificates', 'Certificates'], ['/resources', 'Resources']]],
  ];
}

export default function Layout() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const menu = useRef(null);
  // How much is waiting, shown beside the menu items (staff only).
  const dashboard = useApi(isStaff(user) ? '/dashboard' : null);
  const unread = useApi('/notifications/unread');
  const counts = {
    requests: dashboard.data?.requestCount,
    toReview: dashboard.data?.overall.submitted,
    unread: unread.data?.unread,
  };

  // A chime when the unread number goes up while the app is on the screen. (When the app
  // is closed or hidden, the push notification makes its own sound instead.)
  const waiting = unread.data?.unread;
  const before = useRef(null);
  useEffect(() => {
    if (waiting === undefined) return;
    if (before.current !== null && waiting > before.current && document.visibilityState === 'visible') playChime();
    before.current = waiting;
  }, [waiting]);

  // Attach this device's push notifications to whoever is logged in now.
  useEffect(() => {
    syncPush();
  }, [user.id]);

  const groups = menuFor(user);
  // Everyone edits their own details and password here.
  const accountLink = ['/account', 'My account'];

  // Which part of the app this page belongs to decides its accent colour (see signed-in.css).
  const onPage = (to) => pathname === to || pathname.startsWith(`${to}/`);
  const section = pathname.startsWith('/account')
    ? 'you'
    : groups.find(([, links]) => links.some(([to]) => to !== '/' && onPage(to)))?.[0].toLowerCase() || 'home';

  // Close the panel after moving to another page.
  useEffect(() => menu.current?.close(), [pathname]);

  // `group` lets the phone panel colour each section (see menu.css).
  const navLink = ([to, label, count], group) => (
    <NavLink key={to} to={to} end={to === '/'} data-group={group} onClick={() => menu.current?.close()}>
      {label}
      {counts[count] > 0 && (
        <span className="count" title={`${counts[count]} waiting`}>
          {counts[count]}
        </span>
      )}
    </NavLink>
  );

  return (
    <PresenceProvider enabled={isStaff(user)}>
      <AssistantProvider>
      <a className="skip-link" href="#content">
        Skip to content
      </a>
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
        <nav aria-label="Main">{groups.flatMap(([title, links]) => links.map((link) => navLink(link, title.toLowerCase())))}</nav>
        <div className="who">
          <ThemeSwitch compact />
          <Link to="/account" className="avatar-link" aria-label="My account" title="My account">
            <Avatar person={user} own />
          </Link>
          <span className="who-name">
            {user.name} <small>({ROLE_LABELS[user.role]})</small>
          </span>
          {navLink(accountLink)}
          <button className="ghost" onClick={logout}>
            Log out
          </button>
        </div>
      </header>
      <SideMenu ref={menu} user={user} onLogout={logout}>
        {groups.map(([title, links]) => (
          <Fragment key={title}>
            {title && (
              <p className="side-group" data-group={title.toLowerCase()}>
                {title}
              </p>
            )}
            {links.map((link) => navLink(link, title.toLowerCase()))}
          </Fragment>
        ))}
        <p className="side-group" data-group="you">
          You
        </p>
        {navLink(accountLink, 'you')}
      </SideMenu>
      <main id="content" tabIndex={-1} data-section={section}>
        <Outlet />
      </main>
      <footer>
        <img src="/logo.png" alt="DHARA" className="footer-logo" />
        <strong>DHARA</strong>, an initiative of Anita Humanitarian Foundation
        <br />
        Restoring Nature. Measuring Impact. Empowering People.
      </footer>
      </AssistantProvider>
    </PresenceProvider>
  );
}
