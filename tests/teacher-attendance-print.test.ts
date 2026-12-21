import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeTeacherYear, type TeacherSchoolYear } from '../lib/teacherAnnualAttendance';
import { teacherReportDate, teacherReportMoney, teacherReportMonth } from '../lib/teacherAttendancePrint';
import { buildDays, type Mark, type Rule } from '../lib/teacherAttendanceReport';

const year: TeacherSchoolYear = { id: 'year-test', name: '2026-2027', from: '2026-09-01', to: '2027-08-31', active: true };
const rule: Rule = { cadence: 'weekly', threshold: 3, amount: 1000, effectiveFrom: '2026-08-01', enabled: true };
const mark = (date: string, status: Mark['status']): Mark => ({ date, status, note: 'not returned in the annual summary' });

test('annual report uses the existing weekly threshold, recorded-day percentages and zero for a month without absences', () => {
  const all = buildDays([
    { date: '2026-09-07', scannedAt: '2026-09-07T07:06:00Z', status: 'late', session: 'morning' },
    { date: '2026-09-07', scannedAt: '2026-09-07T13:06:00Z', status: 'present', session: 'afternoon' },
  ], [
    mark('2026-09-08', 'absent'), mark('2026-09-09', 'absent'), mark('2026-09-10', 'absent'),
    mark('2026-10-01', 'present'), mark('2026-10-02', 'present'), mark('2026-10-05', 'excused'),
    mark('2026-08-31', 'present'), mark('2027-09-01', 'present'),
  ]);
  const report = summarizeTeacherYear(year, all, [rule], '2026-11-05');
  assert.equal(report.months.length, 12);
  assert.deepEqual(report.months.slice(0, 3).map(x => [x.month, x.attended, x.late, x.absent, x.excused, x.recorded, x.rate, x.proposedAmount]),
    [['2026-09', 1, 1, 3, 0, 4, 25, 1000], ['2026-10', 2, 0, 0, 1, 3, 2 / 3 * 100, 0], ['2026-11', 0, 0, 0, 0, 0, null, 0]]);
  assert.equal(report.annual.rate, 3 / 7 * 100);
  assert.equal(report.annual.proposedAmount, 1000);
  assert.equal(report.annual.recorded, 7);
  assert.equal(report.annual.absent, 3);
  assert.equal(JSON.stringify(report).includes('not returned'), false);
});

test('weekly amounts follow the month of the Sunday without duplicate or future proposals', () => {
  const all = buildDays([], [mark('2026-09-28', 'absent'), mark('2026-09-29', 'absent'), mark('2026-10-01', 'absent')]);
  const pending = summarizeTeacherYear(year, all, [rule], '2026-10-04');
  assert.equal(pending.annual.proposedAmount, 0);
  const recorded = summarizeTeacherYear(year, all, [rule], '2026-10-05');
  assert.deepEqual(recorded.months.slice(0, 2).map(x => x.proposedAmount), [0, 1000]);
  assert.equal(recorded.annual.proposedAmount, 1000);
  assert.equal(summarizeTeacherYear(year, all, [{ ...rule, enabled: false }], '2026-10-05').annual.proposedAmount, 0);
});

test('French labels preserve dates, month and FCFA on the printed sheet', () => {
  assert.equal(teacherReportDate('2028-02-29'), '29/02/2028');
  assert.equal(teacherReportMonth('2026-09'), 'septembre 2026');
  assert.equal(teacherReportMoney(0), '0 FCFA');
});
