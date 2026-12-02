// Gathers what each intern and mentor has done, and turns it into points.
import { Announcement } from '../models/Announcement.js';
import { Assignment } from '../models/Assignment.js';
import { LoginRecord } from '../models/LoginRecord.js';
import { Resource } from '../models/Resource.js';
import { Session } from '../models/Session.js';
import { Submission } from '../models/Submission.js';
import { User } from '../models/User.js';
import { attendanceOf } from './attendance.js';
import { scorePerson } from './points.js';
import { indexSubmissions, internProgress } from './progress.js';
import { attemptsOfAll, summaryOf } from './quiz.js';
import { approvedInterns } from './scope.js';

const DAY = 24 * 60 * 60 * 1000;

// Returns one entry per active intern and mentor: { user, role, metrics, points }.
// Pass "only" (a user id) to compute a single person.
export async function peopleInsights(only) {
  const one = only ? { _id: only } : {};
  const [interns, mentors] = await Promise.all([
    User.find({ ...approvedInterns, active: true, ...one }).sort({ name: 1 }),
    User.find({ role: 'mentor', active: true, ...one }).sort({ name: 1 }),
  ]);
  const since = new Date(Date.now() - 30 * DAY);
  const [assignments, submissions, sessions, logins, attempts, announcements, resources] = await Promise.all([
    Assignment.find().lean(),
    Submission.find().select('assignment intern status reviewedBy').lean(),
    Session.find().lean(),
    LoginRecord.find({ user: { $in: interns.map((i) => i._id) }, loginAt: { $gt: since } }).select('user loginAt').lean(),
    attemptsOfAll(interns.map((i) => i._id)),
    Announcement.find().select('createdBy').lean(),
    Resource.find().select('createdBy').lean(),
  ]);
  const index = indexSubmissions(submissions);
  const by = (list, id) => list.filter((item) => String(item.createdBy) === id).length;

  const internRows = interns.map((user) => {
    const progress = internProgress(user.id, assignments, index);
    const attendance = attendanceOf(user.id, sessions);
    const quiz = summaryOf(attempts.get(user.id) ?? []);
    const days = new Set(logins.filter((l) => String(l.user) === user.id).map((l) => l.loginAt.toDateString()));
    return {
      user,
      metrics: {
        assigned: progress.total,
        approved: progress.approved,
        submitted: progress.submitted,
        needsChanges: progress.needs_changes,
        overdue: progress.overdue,
        sessionsMarked: attendance.marked,
        attended: attendance.present + attendance.late,
        attendancePercent: attendance.percent,
        quizPoints: quiz.best?.total ? Math.round((quiz.best.score / quiz.best.total) * 20) : 0,
        activeDays: days.size,
      },
    };
  });
  const mentorRows = mentors.map((user) => ({
    user,
    metrics: {
      // Reviews count the latest review of each submission.
      reviews: submissions.filter((s) => String(s.reviewedBy) === user.id).length,
      assignments: by(assignments, user.id),
      announcements: by(announcements, user.id),
      resources: by(resources, user.id),
    },
  }));
  return [...internRows, ...mentorRows].map(({ user, metrics }) => ({
    user,
    role: user.role,
    metrics,
    points: scorePerson(user.role, metrics),
  }));
}
