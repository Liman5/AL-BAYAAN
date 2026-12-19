import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scannerScheduleDraft, validateScannerSchedule } from '../lib/scannerSessionSchedules';

test('les horaires du matin et du soir sont séparés', () => {
  const schedule = { morning: { start: '07:00', lateAfter: '07:30' }, evening: { start: '17:00', lateAfter: '17:30' } };
  assert.deepEqual(validateScannerSchedule(schedule), schedule);
  const draft = scannerScheduleDraft(schedule, 'morning', '07:00', '07:30');
  assert.equal(draft.afternoon.enabled, false);
  assert.equal(draft.evening.lateAfter, '17:30');
});

test('aucune session supplémentaire n’est activée à partir d’une ancienne configuration', () => {
  const draft = scannerScheduleDraft(null, 'afternoon', '13:15', '14:20');
  assert.equal(draft.morning.enabled, false);
  assert.deepEqual(draft.afternoon, { start: '13:15', lateAfter: '14:20', enabled: true });
});

test('refuse les plages incohérentes, inconnues et sans session', () => {
  const morning = { start: '07:00', lateAfter: '07:30' };
  assert.throws(() => validateScannerSchedule({}));
  assert.throws(() => validateScannerSchedule({ night: morning }));
  assert.throws(() => validateScannerSchedule({ morning: { start: '25:00', lateAfter: '07:30' } }));
  assert.throws(() => validateScannerSchedule({ morning, afternoon: { start: '07:15', lateAfter: '14:00' } }));
  assert.throws(() => validateScannerSchedule({ morning: { start: '07:30', lateAfter: '07:00' } }));
});
