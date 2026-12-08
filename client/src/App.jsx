// Decides which page to show, based on the address and the user's role.
import { useLayoutEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import { isCohortAdmin, isStaff } from './roles.js';
import Layout from './components/Layout.jsx';
import Agenda from './pages/Agenda.jsx';
import AccountStatus from './pages/AccountStatus.jsx';
import Account from './pages/Account.jsx';
import AdminAttendance from './pages/admin/Attendance.jsx';
import AdminDashboard from './pages/admin/Dashboard.jsx';
import Logins from './pages/admin/Logins.jsx';
import Notifications from './pages/Notifications.jsx';
import InternAttendance from './pages/intern/Attendance.jsx';
import Resources from './pages/Resources.jsx';
import AssignmentDetail from './pages/admin/AssignmentDetail.jsx';
import Assignments from './pages/admin/Assignments.jsx';
import InternDetail from './pages/admin/InternDetail.jsx';
import Mentors from './pages/admin/Mentors.jsx';
import QuizOverview from './pages/admin/QuizOverview.jsx';
import QuizResults from './pages/admin/QuizResults.jsx';
import Interns from './pages/admin/Interns.jsx';
import Review from './pages/admin/Review.jsx';
import Submissions from './pages/admin/Submissions.jsx';
import ChangePassword from './pages/ChangePassword.jsx';
import InternAssignment from './pages/intern/Assignment.jsx';
import InternDashboard from './pages/intern/Dashboard.jsx';
import CheckIn from './pages/CheckIn.jsx';
import Certificates from './pages/Certificates.jsx';
import Verify from './pages/Verify.jsx';
import Invite from './pages/Invite.jsx';
import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import Signup from './pages/Signup.jsx';
import AI from './pages/AI.jsx';

export default function App() {
  const { user } = useAuth();
  const { pathname } = useLocation();

  // signed-in.css only styles people who are logged in, so the landing page, login,
  // sign-up and invitation forms keep their own look.
  const checkingIn = pathname.startsWith('/checkin/');
  const verifying = pathname === '/verify' || pathname.startsWith('/verify/');
  const loggedIn = Boolean(user) && pathname !== '/invite' && !checkingIn && !verifying;
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('signed-in', loggedIn);
  }, [loggedIn]);

  if (user === undefined) return <p className="loading">Loading…</p>;
  // The mentor invitation page has its own rules.
  if (pathname === '/invite') return <Invite />;
  // The meeting check-in page works for anyone with the link, signed in or not.
  if (checkingIn) return <CheckIn />;
  // Anyone can check a certificate code, signed in or not.
  if (verifying) return <Verify code={decodeURIComponent(pathname.slice('/verify/'.length))} />;
  // Visitors who are not logged in.
  if (!user) {
    return (
      <Routes>
        <Route index element={<Landing />} />
        <Route path="login" element={<Login />} />
        <Route path="signup" element={<Signup />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    );
  }
  // Applicants and deactivated accounts only see their status.
  if (user.status !== 'approved') return <AccountStatus />;
  if (user.mustChangePassword) return <ChangePassword forced />;

  // These checks only choose what to show. The backend enforces the real permissions.
  return (
    <Routes>
      <Route element={<Layout />}>
        {isStaff(user) ? (
          <>
            <Route index element={<AdminDashboard />} />
            <Route path="interns" element={<Interns />} />
            <Route path="interns/:id" element={<InternDetail />} />
            <Route path="assignments" element={<Assignments />} />
            <Route path="assignments/:id" element={<AssignmentDetail />} />
            <Route path="submissions" element={<Submissions />} />
            <Route path="quiz" element={<QuizOverview />} />
            <Route path="logins" element={<Logins />} />
            <Route path="quiz/results/:id" element={<QuizResults />} />
            <Route path="submissions/:id" element={<Review />} />
            {isCohortAdmin(user) && <Route path="mentors" element={<Mentors />} />}
          </>
        ) : (
          <>
            <Route index element={<InternDashboard />} />
            <Route path="assignments/:id" element={<InternAssignment />} />
          </>
        )}
        <Route path="attendance" element={isStaff(user) ? <AdminAttendance /> : <InternAttendance />} />
        <Route path="agenda" element={<Agenda />} />
        <Route path="certificates" element={<Certificates />} />
        <Route path="resources" element={<Resources />} />
        <Route path="ai" element={<AI />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="announcements" element={<Navigate to="/notifications" replace />} />
        <Route path="account" element={<Account />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
