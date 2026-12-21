import assert from 'node:assert/strict';
import test from 'node:test';
import { NextRequest } from 'next/server';
import {
  ANDROID_ACTIVITY_COOKIE,
  ANDROID_IDLE_SECONDS,
  encodeAndroidActivity,
  isAndroidPortal,
  portalAuthStorageKey,
  verifyAndroidActivity,
  workspaceForRole,
} from '../lib/androidSession';
import { proxy } from '../proxy';

const UA = 'Mozilla/5.0 Linux Android ALBAYAAN-Android/1.2.0 ALBAYAAN-NativePrint/1';
const app = 'https://al-bayaan.example';
const idleMs = ANDROID_IDLE_SECONDS * 1000;
const cookie = (role: 'teacher' | 'school_admin', id: string, touchedAt: number) =>
  `userRole=${role}; userId=${id}; ${ANDROID_ACTIVITY_COOKIE}=${encodeURIComponent(encodeAndroidActivity(role, id, touchedAt))}`;

test('Android idle marker expires at seven days, must match both account and role', () => {
  const since = 1_700_000_000_000;
  const marker = encodeAndroidActivity('teacher', 'teacher-profile', since);
  assert.equal(ANDROID_IDLE_SECONDS, 604800);
  assert.ok(verifyAndroidActivity(marker, 'teacher', 'teacher-profile', since + idleMs - 1));
  assert.equal(verifyAndroidActivity(marker, 'teacher', 'teacher-profile', since + idleMs), null);
  assert.ok(verifyAndroidActivity(marker, 'teacher', 'teacher-profile', since - 60_000));
  assert.equal(verifyAndroidActivity(marker, 'teacher', 'teacher-profile', since - 120_001), null);
  assert.equal(verifyAndroidActivity(marker, 'school_admin', 'teacher-profile', since), null);
  assert.equal(verifyAndroidActivity(marker, 'teacher', 'other-profile', since), null);
  assert.equal(verifyAndroidActivity('{invalid', 'teacher', 'teacher-profile', since), null);
  assert.equal(verifyAndroidActivity(null, 'teacher', 'teacher-profile', since), null);
  assert.equal(workspaceForRole('constructor'), null);
  assert.equal(workspaceForRole('super_admin'), '/admin');
  assert.equal(isAndroidPortal(UA), true);
  assert.equal(isAndroidPortal('Mozilla/5.0 Linux Android'), false);
  assert.equal(portalAuthStorageKey('https://example.supabase.co'), 'sb-example-auth-token');
});

test('Android protected route gates expired markers, does not flow teacher into Direction, and leaves web unchanged', () => {
  const now = Date.now();
  const next = (path: string, rawCookie: string, ua = UA) =>
    proxy(new NextRequest(app + path, { headers: { cookie: rawCookie, 'user-agent': ua } }));

  assert.equal(next('/teacher/dashboard', cookie('teacher', 'teacher-profile', now)).status, 200);
  assert.equal(next('/teacher/dashboard', cookie('teacher', 'teacher-profile', now - idleMs)).headers.get('location'), app + '/auth/resume');
  assert.equal(next('/admin', cookie('teacher', 'teacher-profile', now)).headers.get('location'), app + '/auth/login');
  assert.equal(next('/auth/direction', cookie('teacher', 'teacher-profile', now)).status, 200);
  assert.equal(next('/teacher/dashboard', 'userRole=teacher; userId=teacher-profile', 'Mozilla/5.0 Chrome').status, 200);
});

test('Android resume requires a current Supabase bearer and independently verifies the matching active role', async t => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://resume-fixture.example';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'fixture-anon';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture-private';
  let status = 200;
  let adminActive = true;
  let authId = 'admin-auth';
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    assert.equal(url.hostname, 'resume-fixture.example');
    requests++;
    if (url.pathname === '/auth/v1/user') {
      assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer access-synthetic');
      return status === 200 ? Response.json({ id: authId }) : Response.json({}, { status });
    }
    if (url.pathname === '/rest/v1/admins') {
      assert.equal(url.searchParams.get('user_id'), 'eq.' + authId);
      assert.equal(url.searchParams.get('users.status'), 'eq.active');
      return Response.json(adminActive ? [{ admin_level: 'school_admin' }] : []);
    }
    assert.fail('Unexpected network request: ' + url.pathname);
  });

  const { POST } = await import('../app/api/auth/resume/route');
  const open = (id: string, age = 0, token = true, ua = UA) => POST(new NextRequest(app + '/api/auth/resume', {
    method: 'POST',
    headers: {
      cookie: cookie('school_admin', id, Date.now() - age),
      'user-agent': ua,
      ...(token ? { Authorization: 'Bearer access-synthetic' } : {}),
    },
  }));
  assert.equal((await open('admin-auth', idleMs)).status, 401);
  assert.equal((await open('admin-auth', 0, false)).status, 401);
  assert.equal((await open('admin-auth', 0, true, 'Mozilla Android')).status, 401);
  assert.equal(requests, 0);

  const accepted = await open('admin-auth');
  assert.equal(accepted.status, 200);
  assert.equal(accepted.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await accepted.json(), { success: true, destination: '/admin' });
  assert.equal((await open('forged-other-id')).status, 401);
  adminActive = false;
  assert.equal((await open('admin-auth')).status, 401);
  authId = 'teacher-auth';
  assert.equal((await open('admin-auth')).status, 401);
  authId = 'admin-auth';
  status = 503;
  assert.equal((await open('admin-auth')).status, 503);
  status = 401;
  assert.equal((await open('admin-auth')).status, 401);
});

test('real activity extends a session and local logout removes only portal authentication data', async () => {
  const { setAuthCookies, touchAndroidActivity, forgetAndroidSession, getAndroidActivity } = await import('../lib/authClient');
  const properties = ['window', 'document', 'localStorage'] as const;
  const previous = Object.fromEntries(properties.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const cookies = new Map<string, string>();
  const writes: string[] = [];
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://resume-fixture.example';
  const tokenStorageKey = portalAuthStorageKey(process.env.NEXT_PUBLIC_SUPABASE_URL)!;
  const storage = new Map([[tokenStorageKey, 'synthetic-token'], [tokenStorageKey + '-user', 'fixture'], ['albayaan-direction-email', 'contact@example.test']]);
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: { navigator: { userAgent: UA }, location: { protocol: 'https:' } } },
    localStorage: { configurable: true, value: { removeItem: (key: string) => storage.delete(key) } },
    document: { configurable: true, value: {
      get cookie() { return Array.from(cookies, ([k, v]) => `${k}=${v}`).join('; '); },
      set cookie(value: string) {
        writes.push(value);
        const first = value.split(';')[0];
        const equal = first.indexOf('=');
        if (value.includes('Max-Age=0')) cookies.delete(first.slice(0, equal));
        else cookies.set(first.slice(0, equal), first.slice(equal + 1));
      },
    } },
  });
  try {
    setAuthCookies('teacher', 'teacher-profile');
    const first = getAndroidActivity()!;
    assert.ok(first);
    for (const value of writes) {
      assert.match(value, /Max-Age=604800/);
      assert.match(value, /SameSite=Lax; Secure$/);
    }
    assert.ok(touchAndroidActivity(first.touchedAt + idleMs - 1));
    const extended = getAndroidActivity(first.touchedAt + idleMs)!;
    assert.ok(extended.touchedAt > first.touchedAt);
    assert.equal(touchAndroidActivity(extended.touchedAt + idleMs), false);
    forgetAndroidSession();
    assert.equal(getAndroidActivity(), null);
    assert.equal(cookies.size, 0);
    assert.deepEqual(Array.from(storage), [['albayaan-direction-email', 'contact@example.test']]);
  } finally {
    for (const field of properties) {
      const prior = previous[field];
      if (prior) Object.defineProperty(globalThis, field, prior);
      else Reflect.deleteProperty(globalThis, field);
    }
  }
});
