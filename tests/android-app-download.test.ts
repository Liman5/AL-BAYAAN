import test from 'node:test';
import assert from 'node:assert/strict';
import { canOfferAndroidApk, isAndroidApkResponse } from '../lib/androidAppDownload';

test('installer only offered to external browsers on Android', () => {
  const android = 'Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 Mobile Safari/537.36';
  assert.equal(canOfferAndroidApk(android), true);
  assert.equal(canOfferAndroidApk(android + ' ALBAYAAN-Android/1.0.0'), false);
  assert.equal(canOfferAndroidApk('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), false);
  assert.equal(canOfferAndroidApk('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), false);
});

test('installer stays hidden for missing, empty, redirected or HTML downloads', () => {
  const reply = (status: number, type: string, len: string) => ({
    status,
    headers: new Headers({ 'content-type': type, 'content-length': len }),
  });
  assert.equal(isAndroidApkResponse(reply(200, 'application/vnd.android.package-archive', '1234')), true);
  assert.equal(isAndroidApkResponse(reply(200, 'application/octet-stream', '1234')), true);
  assert.equal(isAndroidApkResponse(reply(200, 'application/vnd.android.package-archive', '0')), false);
  assert.equal(isAndroidApkResponse(reply(404, 'text/html', '1234')), false);
  assert.equal(isAndroidApkResponse(reply(302, 'application/vnd.android.package-archive', '1234')), false);
  assert.equal(isAndroidApkResponse(reply(200, 'text/html; charset=utf-8', '1234')), false);
});
