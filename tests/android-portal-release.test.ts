import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { GET } from '../app/api/android-portal/release/route';
import { ANDROID_PORTAL_RELEASE, ANDROID_RELEASE_API, ANDROID_UPDATE_DOWNLOAD, ANDROID_UPDATE_PATH, androidPortalUpdate } from '../lib/androidPortalRelease';
import { proxy } from '../proxy';

const origin = 'https://al-bayaan.vercel.app';
const browser = 'Mozilla/5.0 (Linux; Android 14) Chrome/137.0';
const native = (version: string) => browser + ' ALBAYAAN-Android/' + version + ' ALBAYAAN-NativePrint/1';
const apply = (pathname: string, headers: HeadersInit, method = 'GET') =>
  proxy(new NextRequest(origin + pathname, { headers, method }));

test('the version floor compares semantic numbers, separates the browsers and terminal, and blocks malformed portal markers', () => {
  for (const version of ['1.0.0', '1.1.0', '1.1.999', 'oops', '']) {
    assert.equal(androidPortalUpdate(native(version)).required, true, version);
  }
  for (const version of ['1.2.0', '1.2.1', '1.10.0', '2.0.0']) {
    assert.deepEqual(androidPortalUpdate(native(version)), { installed: version, required: false });
  }
  for (const agent of [browser, 'Desktop Chrome', 'Dart/3.0 (dart:io)']) {
    assert.deepEqual(androidPortalUpdate(agent), { installed: null, required: false });
  }
});

test('obsolete APK cannot access workspace pages or invoke API; current releases and browsers still use ordinary auth', async () => {
  for (const name of ['/auth/resume', '/auth/login', '/admin', '/teacher/dashboard', '/student/dashboard', '/parent/dashboard', '/']) {
    const response = apply(name, { 'user-agent': native('1.1.0') });
    assert.equal(response.status, 307, name);
    assert.equal(response.headers.get('location'), origin + ANDROID_UPDATE_PATH, name);
    assert.match(response.headers.get('Cache-Control') || '', /no-store/);
  }
  const blockedWrite = apply('/api/teacher/grades', { 'user-agent': native('1.1.0') }, 'POST');
  assert.equal(blockedWrite.status, 426);
  assert.deepEqual(await blockedWrite.json(), { code: 'ANDROID_PORTAL_UPDATE_REQUIRED' });
  assert.equal(apply('/auth/resume', { 'user-agent': native('1.2.0') }).status, 200);
  assert.equal(apply('/teacher/dashboard', { 'user-agent': native('2.0.0') }).headers.get('location'), origin + '/auth/resume');
  assert.equal(apply('/teacher/dashboard', { 'user-agent': browser }).headers.get('location'), origin + '/auth/login');
  assert.equal(apply('/api/teacher/grades', { 'user-agent': browser }, 'POST').status, 200);
});

test('release status and the supported download remain available after the gate', async () => {
  const headers = { 'user-agent': native('1.0.0') };
  assert.equal(apply(ANDROID_RELEASE_API, headers).status, 200);
  const response = GET(new Request(origin + ANDROID_RELEASE_API, { headers }));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control') || '', /no-store/);
  assert.deepEqual(await response.json(), { ...ANDROID_PORTAL_RELEASE, installed: '1.0.0', required: true });
  assert.equal(new URL(ANDROID_UPDATE_DOWNLOAD, origin).origin, origin);
  assert.equal(new URL(ANDROID_UPDATE_DOWNLOAD, origin).pathname, '/downloads/al-bayaan.apk');
});


test('the update gate points to the published, signed APK release without blocking its own version', () => {
  const manifest = readFileSync('mobile/school_portal/AndroidManifest.xml', 'utf8');
  const appBinary = readFileSync('public/downloads/al-bayaan.apk');
  assert.ok(manifest.includes(`android:versionName="${ANDROID_PORTAL_RELEASE.latest}"`));
  // Reviewed release 1.2.0: this is the signed archive that was verified in production.
  assert.equal(createHash('sha256').update(appBinary).digest('hex'),
    'd2138087f2b6f41f69e3a9d8cd77a17fb55d121e04f49a80249e665647bfd43c');
  assert.equal(androidPortalUpdate(native(ANDROID_PORTAL_RELEASE.latest)).required, false);
});
