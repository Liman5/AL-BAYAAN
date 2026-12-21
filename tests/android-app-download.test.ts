import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AL_BAYAAN_APK_PATH, isInstalledAndroidApp } from '../lib/androidAppDownload';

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
