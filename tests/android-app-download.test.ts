import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  AL_BAYAAN_ANDROID_PACKAGE, AL_BAYAAN_APK_PATH, isAndroidBrowser,
  isInstalledAndroidApp, isRelatedSchoolAppInstalled,
} from '../lib/androidAppDownload';

test('download is only hidden for the already installed AL-BAYAAN app', () => {
  const android = 'Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 Mobile Safari/537.36';
  assert.equal(isInstalledAndroidApp(android), false);
  assert.equal(isInstalledAndroidApp(android + ' ALBAYAAN-Android/1.0.0'), true);
  assert.equal(isInstalledAndroidApp('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), false);
});

test('the download target ships with the site and is an Android archive', () => {
  const apk = readFileSync(resolve('public', '.' + AL_BAYAAN_APK_PATH));
  assert.ok(apk.length > 4096);
  assert.equal(apk.subarray(0, 4).toString('hex'), '504b0304');
  assert.ok(apk.includes(Buffer.from('AndroidManifest.xml')));
});

test('authenticated prompt targets Android browsers, not the Android shell', () => {
  const android = 'Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 Mobile Safari/537.36';
  assert.equal(isAndroidBrowser(android), true);
  assert.equal(isAndroidBrowser(android + ' ALBAYAAN-Android/1.2.0'), false);
  assert.equal(isAndroidBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), false);
});

test('the manifest associates only the AL-BAYAAN Android package', () => {
  const manifest = JSON.parse(readFileSync(resolve('public', 'al-bayaan.webmanifest'), 'utf8'));
  const rootLayout = readFileSync(resolve('app', 'layout.tsx'), 'utf8');
  assert.ok(rootLayout.includes("manifest: '/al-bayaan.webmanifest'"));
  assert.deepEqual(manifest.related_applications, [{ platform: 'play', id: AL_BAYAAN_ANDROID_PACKAGE }]);
  assert.equal(isRelatedSchoolAppInstalled([]), false);
  assert.equal(isRelatedSchoolAppInstalled([{ platform: 'play', id: 'org.albayaan.terminal' }]), false);
  assert.equal(isRelatedSchoolAppInstalled([{ platform: 'webapp', id: AL_BAYAAN_ANDROID_PACKAGE }]), false);
  assert.equal(isRelatedSchoolAppInstalled(manifest.related_applications), true);
});
