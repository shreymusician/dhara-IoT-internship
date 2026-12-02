// Credit points are worked out by these visible rules, never by the AI, so the
// same work always earns the same points and anyone can check them.

// What each thing is worth. Change the numbers here.
const INTERN_RULES = [
  ['approved', 'Approved assignments', 10],
  ['submitted', 'Work waiting for review', 3],
  ['attended', 'Sessions attended', 4],
  ['quizPoints', 'Dhara Quiz (best score, out of 20)', 1],
  ['activeDays', 'Days active in the last 30', 1],
  ['overdue', 'Overdue assignments', -3],
];
const MENTOR_RULES = [
  ['reviews', 'Submissions reviewed', 5],
  ['assignments', 'Assignments created', 8],
  ['announcements', 'Announcements posted', 2],
  ['resources', 'Resources shared', 3],
];

// Extra points that reward commitment. Each entry is { label, points } and shows
// as its own line in the points table.
export function commitmentBonus(role, metrics) {
  // TODO(human): decide what earns a bonus. Until then nobody gets one, and points
  // come only from the rules above.
  return [];
}

export function scorePerson(role, metrics) {
  const rules = (role === 'intern' ? INTERN_RULES : MENTOR_RULES).map(([key, label, each]) => ({
    label,
    count: metrics[key] ?? 0,
    each,
    points: (metrics[key] ?? 0) * each,
  }));
  const bonuses = commitmentBonus(role, metrics).map(({ label, points }) => ({ label, count: 1, each: points, points }));
  const parts = [...rules, ...bonuses];
  return { total: Math.max(0, parts.reduce((sum, part) => sum + part.points, 0)), parts };
}
