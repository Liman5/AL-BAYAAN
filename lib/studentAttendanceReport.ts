export type AttendanceStatus = 'present' | 'late' | 'absent' | 'excused';
export type AttendanceDay = { date: string; status: AttendanceStatus; source: 'appel' | 'scanner' };
export type AttendanceYear = { id: string; name: string; from: string; to: string };
type Row = { date?: string; local_date?: string; status?: string };
const calendarDay = /^\d{4}-\d{2}-\d{2}$/;
const weight = { excused: 0, absent: 1, present: 2, late: 3 };
const known = (status?: string): status is AttendanceStatus =>
  status === 'excused' || status === 'absent' || status === 'present' || status === 'late';

/** Une ligne par jour. Un appel prévaut : le terminal n'invente jamais une absence. */
export function mergeAttendanceDays(records: Row[], scans: Row[]): AttendanceDay[] {
  const days = new Map<string, AttendanceDay>();
  function add(rows: Row[], source: AttendanceDay['source']) {
    for (const row of rows) {
      const date = source === 'appel' ? row.date : row.local_date;
      if (!date || !calendarDay.test(date) || !known(row.status)) continue;
      if (source === 'scanner' && row.status !== 'present' && row.status !== 'late') continue;
      const previous = days.get(date);
      if (!previous || previous.source !== source || weight[row.status] > weight[previous.status]) {
        days.set(date, { date, status: row.status, source });
      }
    }
  }
  add(scans, 'scanner');
  add(records, 'appel');
  return [...days.values()].sort((a, b) => b.date.localeCompare(a.date));
}

export function attendanceStats(days: AttendanceDay[]) {
  const counts = { present: 0, late: 0, absent: 0, excused: 0 };
  for (const day of days) counts[day.status]++;
  const attended = counts.present + counts.late;
  return { ...counts, attended, total: days.length, rate: days.length ? attended * 100 / days.length : null };
}

export function attendanceMonths(year: AttendanceYear) {
  if (!calendarDay.test(year.from) || !calendarDay.test(year.to) || year.from > year.to) return [];
  const [y, m] = year.from.split('-').map(Number);
  if (m < 1 || m > 12) return [];
  const months: string[] = [];
  for (let step = 0; step < 24; step++) {
    const ordinal = m - 1 + step;
    const month = String(y + Math.floor(ordinal / 12)) + '-' + String(ordinal % 12 + 1).padStart(2, '0');
    if (month > year.to.slice(0, 7)) break;
    months.push(month);
  }
  return months;
}
