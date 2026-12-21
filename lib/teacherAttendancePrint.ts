import { monthBounds, type Day, type PersonReport } from './teacherAttendanceReport';

export const TEACHER_REPORT_NOTE = 'Une ligne par journée renseignée. Les jours sans pointage ni confirmation ne sont pas comptés. Les retards comptent comme présence. Une saisie administrative prime sur le scanner.';
export const teacherStatusText = { present: 'Présent', late: 'Retard', absent: 'Absence confirmée', excused: 'Absence excusée' } as const;
const sessionLabels: Record<string, string> = { morning: 'Matin', afternoon: 'Après-midi', evening: 'Soir' };
const dateFormatter = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeZone: 'Africa/Lome' });
const monthFormatter = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'Africa/Lome' });
const timeFormatter = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lome' });
const numberFormatter = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

export const teacherReportDate = (date: string) => dateFormatter.format(new Date(date + 'T00:00:00Z'));
export const teacherReportMonth = (month: string) => monthFormatter.format(new Date(month + '-01T00:00:00Z'));
export const teacherReportMoney = (amount: number) => numberFormatter.format(amount) + ' FCFA';

export function teacherScanLabels(day: Day) {
  return day.scans.map(scan => {
    const time = Number.isNaN(Date.parse(scan.scannedAt)) ? '' : timeFormatter.format(new Date(scan.scannedAt));
    return [sessionLabels[scan.session] || 'Session', time, scan.status === 'late' ? '(retard)' : ''].filter(Boolean).join(' ');
  });
}

export function teacherReportStats(person: PersonReport): [string, string | number][] {
  const { attended, late, absent, excused, recorded, rate } = person.totals;
  return [
    ['Présences', attended], ['Retards', late], ['Absences confirmées', absent],
    ['Absences excusées', excused], ['Jours renseignés', recorded],
    ['Taux de présence', rate === null ? '—' : numberFormatter.format(rate) + ' %'],
  ];
}

export function teacherReportPeriod(month: string) {
  const { start, end } = monthBounds(month);
  return 'Du ' + teacherReportDate(start) + ' au ' + teacherReportDate(end);
}

export function teacherReportPages(person: PersonReport) {
  // Leave extra space for up to five proposed weekly penalties on the last page.
  const maxFirst = person.penalties.length ? 24 : 31;
  const chunks: Day[][] = [person.days.slice(0, maxFirst)];
  for (let offset = maxFirst; offset < person.days.length; offset += 24) {
    chunks.push(person.days.slice(offset, offset + 24));
  }
  return chunks;
}
