import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTeacherSubjects } from '../lib/teacherSubjects';
import { attendanceMonths, attendanceStats, mergeAttendanceDays } from '../lib/studentAttendanceReport';

test('matières libres en français et en anglais, sans doublon de casse ou d’accent', () => {
  assert.deepEqual(parseTeacherSubjects([' Éducation  civique ', 'education civique', 'Computer Science']), ['Éducation civique', 'Computer Science']);
  assert.deepEqual(parseTeacherSubjects([]), []);
  assert.equal(parseTeacherSubjects([45]), null);
  assert.equal(parseTeacherSubjects(['a'.repeat(81)]), null);
  assert.equal(parseTeacherSubjects([' ']), null);
});

test('scanner et appel ne comptent pas deux fois ; l’appel prime et le retard est une présence', () => {
  const days = mergeAttendanceDays([
    { date: '2026-09-15', status: 'late' }, { date: '2026-09-15', status: 'present' },
    { date: '2026-09-16', status: 'absent' }, { date: '2026-10-01', status: 'excused' },
  ], [
    { local_date: '2026-09-15', status: 'present' }, { local_date: '2026-09-16', status: 'present' },
    { local_date: '2026-09-17', status: 'present' }, { local_date: '2026-09-17', status: 'present' },
    { local_date: '2026-09-18', status: 'unknown' }, { local_date: '2026-09-19', status: 'absent' },
  ]);
  assert.deepEqual(days.map(({ status, source }) => [status, source]), [['excused', 'appel'], ['present', 'scanner'], ['absent', 'appel'], ['late', 'appel']]);
  assert.equal(attendanceStats(days).rate, 50);
  const september = attendanceStats(days.filter((d) => d.date.startsWith('2026-09-')));
  assert.deepEqual(september, { present: 1, late: 1, absent: 1, excused: 0, attended: 2, total: 3, rate: 200 / 3 });
  assert.equal(attendanceStats([]).rate, null);
});

test('les filtres couvrent les mois d’une année scolaire de part et d’autre de janvier', () => {
  const months = attendanceMonths({ id: 'year', name: '2026-2027', from: '2026-09-14', to: '2027-07-01' });
  assert.equal(months.length, 11);
  assert.equal(months[0], '2026-09');
  assert.equal(months[4], '2027-01');
  assert.equal(months.at(-1), '2027-07');
});
