import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';

test('admin grade inputs require a verified active admin before touching records', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    assert.equal(url.origin, 'https://school.example');
    if (url.pathname === '/auth/v1/user') {
      const token = new Headers(init?.headers).get('authorization');
      if (token === 'Bearer mock-expired') return Response.json({ message: 'expired' }, { status: 401 });
      assert.ok(token === 'Bearer mock-admin' || token === 'Bearer mock-teacher');
      return Response.json({ id: token === 'Bearer mock-admin' ? 'test-admin' : 'test-teacher', aud: 'authenticated' });
    }
    assert.equal(url.pathname, '/rest/v1/admins');
    assert.equal(url.searchParams.get('users.status'), 'eq.active');
    assert.equal(init?.method, 'GET');
    return Response.json(url.searchParams.get('user_id') === 'eq.test-admin' ? [{ school_id: 'test-school' }] : []);
  });
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://school.example';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-key-only';

  const assignments = await import('../app/api/admin/class-assignments/route');
  const enrollments = await import('../app/api/admin/enrollments/route');
  const bulletins = await import('../app/api/admin/bulletins/route');
  const cases = [
    [assignments.POST, '/class-assignments', 'POST'],
    [assignments.DELETE, '/class-assignments', 'DELETE'],
    [enrollments.POST, '/enrollments', 'POST'],
    [enrollments.DELETE, '/enrollments', 'DELETE'],
    [bulletins.PUT, '/bulletins', 'PUT'],
  ] as const;

  for (const [handler, path, method] of cases) {
    for (const [token, status] of [[null, 401], ['mock-expired', 401], ['mock-teacher', 403], ['mock-admin', 400]] as const) {
      const request = new NextRequest('https://app.example/api/admin' + path, {
        method,
        headers: {
          'Content-Type': 'application/json',
          cookie: 'userId=test-admin; userRole=admin',
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
        ...(method === 'DELETE' ? {} : { body: '{}' }),
      });
      const res = await handler(request);
      assert.equal(res.status, status, method + ' ' + path + ' : ' + token);
    }
  }
});
