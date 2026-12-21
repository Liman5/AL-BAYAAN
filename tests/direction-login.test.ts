import test from 'node:test';
import assert from 'node:assert/strict';

import { canShowDirectionShortcut, isDirectionRole, DIRECTION_LOGIN_PATH } from '../lib/workspaceLogin';

test('the profile shortcut is only offered to a headmaster and is not an admin URL', () => {
  assert.equal(canShowDirectionShortcut('headmaster'), true);
  for (const role of ['teacher', 'school_admin', 'super_admin', '', undefined]) {
    assert.equal(canShowDirectionShortcut(role), false);
  }
  assert.equal(DIRECTION_LOGIN_PATH, '/auth/direction');
  assert.equal(isDirectionRole('teacher'), false);
});

test('direction reauthentication verifies real active admin ownership and does not accept a teacher or activation code', async t => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://direction-fixture.example';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'fixture-anon';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture-private';
  const id = { admin: 'a-admin', teacher: 'a-teacher', inactive: 'a-suspended', noRole: 'a-nonadmin' };
  let tokenRequests = 0;
  let currentRole: string = 'super_admin';
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    assert.equal(url.origin, 'https://direction-fixture.example');
    const p = url.searchParams;
    if (url.pathname === '/auth/v1/token') {
      tokenRequests++;
      const { email, password } = JSON.parse(String(init?.body));
      const key = email.split('@')[0] as keyof typeof id;
      if (!(key in id) || password !== 'fixture-password') return Response.json({}, { status: 400 });
      return Response.json({ user: { id: id[key] }, access_token: 'fixture-access', refresh_token: 'fixture-refresh' });
    }
    if (url.pathname === '/rest/v1/teacher_login_accounts') {
      return Response.json(p.get('auth_user_id') === 'eq.' + id.teacher ? [{ teacher_id: 't', setup_expires_at: '2099-01-01T00:00:00Z' }] : []);
    }
    if (url.pathname === '/rest/v1/admins') {
      const uid = p.get('user_id');
      if (p.get('select')?.includes('admin_level')) {
        assert.equal(p.get('users.status'), 'eq.active');
        return Response.json(uid === 'eq.' + id.admin ? [{ admin_level: currentRole }] : []);
      }
      return Response.json(uid === 'eq.' + id.admin ? [{ user_id: id.admin }] : []);
    }
    assert.fail('Unexpected network operation: ' + url.pathname);
  });
  const { POST } = await import('../app/api/auth/login-email/route');
  const login = (email: string, options: object = {}) => POST(new Request('https://app.example/api/auth/login-email', {
    method: 'POST', body: JSON.stringify({ workspace: 'direction', email: email + '@example.com', password: 'fixture-password', ...options }),
  }));
  for (const alias of ['teacher','inactive','noRole']) {
    const denied = await login(alias);
    assert.equal(denied.status, 401);
    assert.equal((await denied.json()).session, undefined);
  }
  const bad = await login('admin', { password: 'wrong-password' });
  assert.equal(bad.status, 401);
  const tokenCount = tokenRequests;
  assert.equal((await login('admin', { newPassword: 'not-authorized' })).status, 401);
  assert.equal(tokenRequests, tokenCount);
  currentRole = 'teacher';
  assert.equal((await login('admin')).status, 401);
  for (const role of ['super_admin', 'school_admin']) {
    currentRole = role;
    const accepted = await login('admin');
    assert.equal(accepted.status, 200);
    assert.equal(accepted.headers.get('cache-control'), 'private, no-store');
    assert.equal((await accepted.json()).directionRole, role);
  }
  assert.equal((await login('admin', { workspace: 'teaching' })).status, 401);
});
