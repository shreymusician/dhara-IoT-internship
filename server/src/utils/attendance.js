// Counts how often one intern attended. "Late" still counts as attending.
export function attendanceOf(internId, sessions) {
  const counts = { marked: 0, present: 0, late: 0, absent: 0, percent: null };
  for (const session of sessions) {
    const record = session.records.find((r) => String(r.intern) === String(internId));
    if (!record) continue;
    counts.marked += 1;
    counts[record.status] += 1;
  }
  if (counts.marked) counts.percent = Math.round(((counts.present + counts.late) / counts.marked) * 100);
  return counts;
}
