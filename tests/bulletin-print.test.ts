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

test('official print styles retain the layout in an isolated, named A4 page', () => {
  const template = readFileSync('data/bulletins/bulletin-modele.html', 'utf8');
  const css = template.match(/<style>([\s\S]*?)<\/style>/)?.[1];
  assert.ok(css);
  const result = bulletinShadowStyles(css);
  assert.match(result, /:host\{\s*--green/);
  assert.match(result, /:host\{font-family:/);
  assert.match(result, /\.page\{position:relative;width:210mm;height:297mm/);
  assert.doesNotMatch(result, /@page\{/);
  assert.match(result, /page: albayaan-bulletin/);
});
