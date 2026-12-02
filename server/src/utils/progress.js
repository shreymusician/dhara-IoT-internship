// Turns assignments + submissions into the numbers shown on the dashboards.
import { config } from '../config.js';

// Today's date as "YYYY-MM-DD" in the internship's time zone.
export function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone }).format(new Date());
}

// Whole days from today to a "YYYY-MM-DD" due date: 0 is today, negative is past.
export function daysUntil(dueDate) {
  return dueDate ? Math.round((Date.parse(dueDate) - Date.parse(today())) / 86_400_000) : null;
}

// Status of one assignment for one intern.
export function statusOf(assignment, submission) {
  if (submission) return submission.status;
  if (assignment.dueDate && assignment.dueDate < today()) return 'overdue';
  return 'pending';
}

export const pairKey = (assignmentId, internId) => `${assignmentId}:${internId}`;

export function indexSubmissions(submissions) {
  return new Map(submissions.map((s) => [pairKey(s.assignment, s.intern), s]));
}

export function emptyCounts() {
  return { total: 0, pending: 0, overdue: 0, submitted: 0, approved: 0, needs_changes: 0, percent: 0 };
}

// "percent" is the share of assigned work that has been approved.
export function countStatuses(statuses) {
  const counts = emptyCounts();
  for (const status of statuses) {
    counts.total += 1;
    counts[status] += 1;
  }
  if (counts.total) counts.percent = Math.round((counts.approved / counts.total) * 100);
  return counts;
}

export function internProgress(internId, assignments, submissionIndex) {
  const mine = assignments.filter((a) => a.assignedTo.some((id) => String(id) === String(internId)));
  return countStatuses(mine.map((a) => statusOf(a, submissionIndex.get(pairKey(a._id, internId)))));
}
