import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeAndroidActivity, ANDROID_IDLE_SECONDS } from '../lib/androidSession';
import { parseTeacherReturn, teacherReturnDestination } from '../lib/androidDirectionReturn';

const snapshot = (time: number) => ({
  marker: encodeAndroidActivity('teacher', 'teacher-profile', time),
  userId: 'teacher-profile',
  destination: '/teacher/grades',
  accessToken: 'synthetic-access-token',
  refreshToken: 'synthetic-refresh-token',
});

test('teacher history restores only an allowed path and only while the same snapshot is still valid', () => {
  const now = Date.now();
  assert.equal(parseTeacherReturn(JSON.stringify(snapshot(now)), now)?.destination, '/teacher/grades');
  assert.equal(parseTeacherReturn(JSON.stringify(snapshot(now - ANDROID_IDLE_SECONDS * 1000)), now), null);
  assert.equal(parseTeacherReturn(JSON.stringify({ ...snapshot(now), userId: 'wrong' }), now), null);
  for (const destination of ['/admin', 'https://site.example/teacher/grades', '//partner', '/teacher/grades?next=/admin']) {
    assert.equal(teacherReturnDestination(destination), '/teacher/dashboard');
  }
});

test('return independently verifies an active teacher and never uses admin as teacher', async t => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://return-teacher-fixture.test';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'fixture-anon';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture-private';
  let active = true;
  let admin = false;
  const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
  t.mock.method(globalThis, 'fetch', async (input: Request | URL | string) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname === '/auth/v1/user') return json({ id: 'auth-user' });
    if (url.pathname.endsWith('/admins')) return json(admin ? [{ user_id: 'auth-user' }] : []);
    if (url.pathname.endsWith('/teacher_login_accounts')) return json([{ teacher_id: 'teacher-id', setup_expires_at: null }]);
    if (url.pathname.endsWith('/teacher_profiles')) return json(active ? [{ id: 'teacher-id', user_id: 'teacher-profile' }] : []);
    return json({}, 500);
  });
  const { POST } = await import('../app/api/auth/return-teacher/route');
  const request = (userAgent = 'ALBAYAAN-Android/1.2.0', userId = 'teacher-profile') => new Request('https://portal.test/api/auth/return-teacher', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': userAgent, authorization: 'Bearer example-token' },
    body: JSON.stringify({ ...snapshot(Date.now()), userId }),
  });
  assert.equal((await POST(request())).status, 200);
  assert.equal((await POST(request('Chrome'))).status, 401);
  assert.equal((await POST(request(undefined, 'other-profile'))).status, 401);
  admin = true;
  assert.equal((await POST(request())).status, 401);
  admin = false;
  active = false;
  assert.equal((await POST(request())).status, 401);
});
