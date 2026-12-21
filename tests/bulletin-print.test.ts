import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { ANDROID_SYSTEM_PRINT_PATH, bulletinShadowStyles, hasNativeBulletinPrint } from '../lib/bulletinPrint';

test('bulletin system print is enabled only in a compatible Android APK', () => {
  assert.equal(hasNativeBulletinPrint('Chrome/136 Mobile'), false);
  assert.equal(hasNativeBulletinPrint('ALBAYAAN-Android/1.0.0'), false);
  assert.equal(hasNativeBulletinPrint('ALBAYAAN-Android/1.2.0 ALBAYAAN-NativePrint/1'), true);
  const native = readFileSync('mobile/school_portal/src/fr/albayaan/portal/PortalActivity.java', 'utf8');
  assert.ok(native.includes('"' + ANDROID_SYSTEM_PRINT_PATH + '"'));
});

test('official print styles use light DOM page breaks outside the isolated layout', () => {
  const template = readFileSync('data/bulletins/bulletin-modele.html', 'utf8');
  const css = template.match(/<style>([\s\S]*?)<\/style>/)?.[1];
  assert.ok(css);
  const result = bulletinShadowStyles(css);
  assert.match(result, /:host\{\s*--green/);
  assert.match(result, /:host\{font-family:/);
  assert.match(result, /\.page\{position:relative;width:210mm;height:297mm/);
  assert.doesNotMatch(result, /@page\{/);
  assert.match(result, /page-break-after: auto/);
  const outer = readFileSync('app/globals.css', 'utf8');
  assert.match(outer, /page: albayaan-bulletin/);
  assert.match(outer, /\.albayaan-bulletin-print-page \+ \.albayaan-bulletin-print-page \{\s*page-break-before: always/);
});

import { orderBulletinEntries } from '../lib/bulletins';

test('groups exactly the selected bulletins by descending average, preserving ties and putting missing averages last', () => {
  const rows = [null, 18, 0, 18, 12].map((moyenne, index) => ({ student: { id: String(index) }, moyenne }));
  const bulletins = ['Non classé', 'Premier A', 'Zéro', 'Premier B', 'Milieu'];
  assert.deepEqual(orderBulletinEntries(rows, bulletins), ['Premier A', 'Premier B', 'Milieu', 'Zéro', 'Non classé']);
  assert.deepEqual(orderBulletinEntries(rows, bulletins, ['0', '4', '1', '1']), ['Premier A', 'Milieu', 'Non classé']);
  assert.equal(orderBulletinEntries(rows, bulletins, ['1', 'introuvable']), null);
});
