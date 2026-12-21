import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateTeacherActivationCode } from '../lib/teacherActivationCode';
import { emailForTeacher, phoneForTeacher, teacherPasswordValid } from '../lib/teacherLogin';

test('teacher identifiers use a canonical value; invalid and placeholder addresses cannot activate', () => {
  assert.equal(phoneForTeacher('90 12 34 56'), '+22890123456');
  assert.equal(phoneForTeacher('00228 90 12 34 56'), '+22890123456');
  assert.equal(phoneForTeacher('+233 594 225 745'), '+233594225745');
  for (const v of ['+2281234', 'teacher', '+22890123456 ext 7', '000011112222', '+012345678']) assert.equal(phoneForTeacher(v), null);
  assert.equal(emailForTeacher(' PROF@EXEMPLE.COM '), 'prof@exemple.com');
  assert.equal(emailForTeacher('enseignant@albayan.local'), null);
  assert.equal(teacherPasswordValid('short'), false);
  assert.equal(teacherPasswordValid('A9k4xZ'), true);
  assert.equal(teacherPasswordValid('é'.repeat(40)), false);
});

test('phone and email require the admin-issued code then the same new password, with no SMS or email delivery', async t => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://school.example';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'mock-anon';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-server';
  const authId = '2fe110dc-fd4a-4796-b103-f982941b8d24';
  const email = 'teacher@school.example';
  const phone = '+22890123456';
  let expires: string | null = '2099-01-01T00:00:00.000Z';
  let saved = 'temporary-code';
  let updates = 0;
  let active = true;
  let adminCollision = false;
  t.mock.method(globalThis, 'fetch', async (req: string, init?: RequestInit) => {
    const url = new URL(req);
    const p = url.searchParams;
    const path = url.pathname;
    if (path === '/auth/v1/token') {
      const value = JSON.parse(String(init?.body));
      return value.email === email && value.password === saved
        ? Response.json({ user: { id: authId, email }, access_token: 'session', refresh_token: 'refresh' })
        : Response.json({}, { status: 400 });
    }
    if (path === '/auth/v1/admin/users/' + authId) {
      if (init?.method === 'PUT') { updates++; saved = JSON.parse(String(init.body)).password; }
      return Response.json({ id: authId, email });
    }
    if (path === '/rest/v1/admins') {
      assert.equal(p.get('user_id'), 'eq.' + authId);
      return Response.json(adminCollision ? [{ user_id: authId }] : []);
    }
    if (path === '/rest/v1/teacher_login_accounts') {
      if (init?.method === 'PATCH') {
        assert.equal(p.get('setup_expires_at'), 'eq.' + expires);
        assert.equal(JSON.parse(String(init.body)).setup_expires_at, null);
        expires = null;
        return Response.json({ teacher_id: 'tp-1' });
      }
      return Response.json(p.get('phone') && p.get('phone') !== 'eq.' + phone ? [] :
        [{ auth_user_id: authId, teacher_id: 'tp-1', email, phone, setup_expires_at: expires }]);
    }
    if (path === '/rest/v1/teacher_profiles') {
      assert.equal(p.get('id'), 'eq.tp-1');
      assert.equal(p.get('status'), 'eq.active');
      assert.equal(p.get('staff_role'), 'in.(teacher,headmaster)');
      return Response.json(active ? [{ id: 'tp-1', user_id: 'legacy-user-1', school_id: 'school-1' }] : []);
    }
    throw new Error('Unexpected request: ' + path);
  });
  const { POST } = await import('../app/api/auth/login-email/route');
  const signIn = (payload: object) => POST(new Request('https://app.example/api/auth/login-email', { method: 'POST', body: JSON.stringify(payload) }));
  assert.equal((await signIn({ phone: '91 00 00 00', password: saved })).status, 401);
  assert.equal((await signIn({ email, password: 'guess', newPassword: 'test-password1' })).status, 401);
  assert.equal(updates, 0);
  expires = '2001-01-01T00:00:00Z';
  assert.equal((await signIn({ phone, password: saved })).status, 403);
  expires = '2099-01-01T00:00:00.000Z';
  const setup = await (await signIn({ phone: '90 12 34 56', password: saved })).json();
  assert.deepEqual(setup, { success: false, needsPassword: true });
  assert.equal((await signIn({ phone, password: saved, newPassword: 'short' })).status, 400);
  assert.equal(updates, 0);
  assert.deepEqual(await (await signIn({ phone, password: saved, newPassword: 'A9k4xZ' })).json(), { success: true, activated: true });
  assert.equal(updates, 1);
  assert.equal((await signIn({ phone, password: 'temporary-code' })).status, 401);
  for (const ident of [{ phone }, { email }]) {
    const result = await signIn({ ...ident, password: saved });
    assert.equal(result.status, 200);
    assert.equal((await result.json()).session.access_token, 'session');
  }
  adminCollision = true;
  assert.equal((await signIn({ phone, password: saved })).status, 401);
  adminCollision = false;
  active = false;
  assert.equal((await signIn({ phone, password: saved })).status, 401);
});

test('generated temporary codes are short, uppercase and free of ambiguous letters', () => {
  const codes = Array.from({ length: 30 }, generateTeacherActivationCode);
  for (const code of codes) assert.match(code, /^[A-HJ-NP-Z]{8}$/);
  assert.ok(new Set(codes).size > 1);
});

test('active director receives a separate teaching login, never a reset on an administrative account', async t => {
  const adminId = '2fe110dc-fd4a-4796-b103-f982941b8d24';
  const newId = 'dcb24c9b-7aa3-44c5-a857-b2c279eba8ae';
  let directAccount = false;
  let establishedCode = '';
  let creates = 0;
  t.mock.method(globalThis, 'fetch', async (req: string, init?: RequestInit) => {
    const url = new URL(req);
    const p = url.searchParams;
    const path = url.pathname;
    if (path === '/auth/v1/user') return Response.json({ id: adminId });
    if (path === '/rest/v1/admins') {
      assert.equal(p.get('user_id'), 'eq.' + adminId);
      return Response.json([{ user_id: adminId, school_id: 'school-a' }]);
    }
    if (path === '/rest/v1/teacher_profiles') {
      assert.equal(p.get('staff_role'), 'in.(teacher,headmaster)');
      assert.equal(p.get('status'), 'eq.active');
      return Response.json([{ id: 'director-a', user_id: directAccount ? adminId : 'local-director', school_id: 'school-a' }]);
    }
    if (path === '/rest/v1/teacher_login_accounts') {
      if (init?.method !== 'POST') return Response.json([]);
      const link = JSON.parse(String(init.body));
      assert.equal(link.teacher_id, 'director-a');
      assert.equal(link.auth_user_id, newId);
      return Response.json({ teacher_id: link.teacher_id });
    }
    if (path === '/rest/v1/users') return Response.json([]);
    if (path === '/auth/v1/admin/users' && init?.method === 'POST') {
      creates++;
      establishedCode = JSON.parse(String(init.body)).password;
      return Response.json({ id: newId, email: 'direction@school.example' });
    }
    assert.fail('Unexpected Auth operation: ' + path);
  });
  const { PATCH } = await import('../app/api/admin/teachers/login/route');
  const activate = () => PATCH(new Request('https://app.example/api/admin/teachers/login', {
    method: 'PATCH', headers: { Authorization: 'Bearer admin-session' },
    body: JSON.stringify({ profileId: 'director-a', email: 'direction@school.example', issueCode: true }),
  }));
  const result = await activate();
  assert.equal(result.status, 200);
  assert.equal((await result.json()).temporaryCode, establishedCode);
  assert.match(establishedCode, /^[A-HJ-NP-Z]{8}$/);
  directAccount = true;
  assert.equal((await activate()).status, 409);
  assert.equal(creates, 1);
});