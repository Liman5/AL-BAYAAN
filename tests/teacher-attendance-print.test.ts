import test from 'node:test';
import assert from 'node:assert/strict';
import { totals, type Day, type PersonReport } from '../lib/teacherAttendanceReport';
import { teacherReportPages, teacherReportPeriod, teacherReportStats, teacherScanLabels } from '../lib/teacherAttendancePrint';

const makePerson = (count: number): PersonReport => {
  const days: Day[] = Array.from({ length: count }, (_, i) => {
    const day = '2026-05-' + String(i + 1).padStart(2, '0');
    return { date: day, source: 'qr', status: 'present', note: '', scans: [
      { date: day, scannedAt: day + 'T07:04:00Z', session: 'morning', status: 'present' },
      { date: day, scannedAt: day + 'T13:06:00Z', session: 'afternoon', status: 'late' },
    ] };
  });
  return { id: 'fixture', name: 'Enseignante Fictive', matricule: 'FICTIF', days, totals: totals(days), penalties: [] };
};

test('printed attendance keeps the monthly totals and distinguishes scans', () => {
  const person = makePerson(2);
  assert.deepEqual(teacherReportStats(person).map(row => row[1]), [2, 0, 0, 0, 2, '100 %']);
  assert.deepEqual(teacherScanLabels(person.days[0]), ['Matin 07:04', 'Après-midi 13:06 (retard)']);
  assert.equal(teacherReportPeriod('2028-02'), 'Du 01/02/2028 au 29/02/2028');
  assert.equal(teacherReportStats(makePerson(0))[5][1], '—');
});

test('printed attendance keeps a blank report and preserves long report rows without duplication', () => {
  assert.deepEqual(teacherReportPages(makePerson(0)), [[]]);
  const person = makePerson(31);
  assert.deepEqual(teacherReportPages(person).map(page => page.length), [31]);
  person.penalties.push({ periodStart: '2026-05-01', periodEnd: '2026-05-31', absenceCount: 3, amount: 1000 });
  const pages = teacherReportPages(person);
  assert.deepEqual(pages.map(page => page.length), [24, 7]);
  assert.deepEqual(pages.flat(), person.days);
});
