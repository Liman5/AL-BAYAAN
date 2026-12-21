import { test } from 'node:test';
import assert from 'node:assert/strict';

test('teacher workspace uses verified profile, active assignments, permitted scores and own attendance', async (t) => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://teacher-fixture.example';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture-only';
  const [{ POST: dashboard }, { GET: attendance, POST: writeAttendance }, { GET: scans }, { GET: render }] = await Promise.all([
    import('../app/api/teacher/data/route'), import('../app/api/teacher/attendance/route'),
    import('../app/api/teacher/scan-attendance/route'), import('../app/api/bulletins/render/route'),
  ]);
  const frame = { id: 'a-maths', class_id: 'a', academic_year_id: 'y', subject: 'Mathématiques',
    classes: { id: 'a', name: '6e A', academic_year_id: 'y' }, academic_years: { id: 'y', name: '2026-2027' },
    start_date: '2020-01-01T00:00:00Z', end_date: null };
  const fixtureGrades = [
    { id: 'ok', student_id: 'pupil', class_id: 'a', academic_year_id: 'y', subject: 'Math' },
    { id: 'wrong-subject', student_id: 'pupil', class_id: 'a', academic_year_id: 'y', subject: 'Anglais' },
    { id: 'wrong-pupil', student_id: 'withdrawn', class_id: 'a', academic_year_id: 'y', subject: 'Math' },
  ];
  let writes = 0;
  let rosters = 0;
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const p = url.searchParams;
    const h = new Headers(init?.headers);
    assert.equal(url.origin, 'https://teacher-fixture.example');
    if (url.pathname === '/auth/v1/user') {
      return Response.json({ id: h.get('authorization') === 'Bearer active' ? 'auth-id' : 'unlinked' });
    }
    switch (url.pathname) {
      case '/rest/v1/admins': return Response.json([]);
      case '/rest/v1/teacher_login_accounts':
        return Response.json(p.get('auth_user_id') === 'eq.auth-id' ? [{ teacher_id: 'teacher', setup_expires_at: null }] : []);
      case '/rest/v1/teacher_profiles':
        if (p.get('select')?.includes('photo_url')) {
          assert.equal(p.get('id'), 'eq.teacher');
          return Response.json({ id: 'teacher', photo_url: '/fixture-card.jpg', matricule: 'T1', users: { first_name: 'Test', last_name: 'Teacher' } });
        }
        assert.equal(p.get('status'), 'eq.active');
        return Response.json(p.get('id') === 'eq.teacher' ? [{ id: 'teacher', user_id: 'legacy-employee', school_id: 'school' }] : []);
      case '/rest/v1/academic_years':
        return Response.json([{ is_active: true, start_date: '2020-01-01T00:00:00Z' }]);
      case '/rest/v1/class_assignments':
        assert.equal(p.get('teacher_id'), 'eq.teacher');
        return Response.json(p.get('class_id') ? (p.get('class_id') === 'eq.a' ? [frame] : []) : [frame,
          { ...frame, id: 'expired', class_id: 'c', classes: { ...frame.classes, id: 'c' }, end_date: '2021-01-01T00:00Z' }]);
      case '/rest/v1/student_enrollments':
        rosters++;
        assert.ok(['eq.a', 'in.(a)'].includes(p.get('class_id') ?? ''));
        assert.equal(p.get('or'), '(status.eq.active,status.is.null)');
        assert.ok(!p.get('select')?.includes('email'));
        return Response.json([{ student_id: 'pupil', class_id: 'a', academic_year_id: 'y', students: { id: 'pupil', matricule: 'FAKE', users: { first_name: 'Fake' } } }]);
      case '/rest/v1/class_sections': return Response.json([]);
      case '/rest/v1/homeworks': return Response.json([]);
      case '/rest/v1/student_grades': return Response.json(fixtureGrades);
      case '/rest/v1/terminal_attendance_events':
        if (p.get('person_type') === 'eq.staff') {
          assert.equal(p.get('staff_user_id'), 'eq.legacy-employee');
          return Response.json([{ id: 'staff-scan', status: 'present', session: 'morning', scanned_at: '2026-12-21T07:20:00Z' }]);
        }
        assert.equal(p.get('student_id'), 'in.(pupil)');
        return Response.json([{ student_id: 'pupil', status: 'present', session: 'morning' }, { student_id: 'pupil', status: 'present', session: 'evening' }]);
      case '/rest/v1/attendance_records':
        if (init?.method === 'POST') {
          writes++;
          const [row] = JSON.parse(String(init.body));
          assert.equal(row.teacher_id, 'teacher');
          assert.equal(row.id, 'kept-record');
          assert.equal(row.student_id, 'pupil');
          assert.equal(row.comment, 'note');
          return new Response(null, { status: 201 });
        }
        return Response.json([{ id: 'kept-record', student_id: 'pupil', class_id: 'a', academic_year_id: 'y', status: 'present' }]);
    }
    throw new Error(url.pathname);
  });
  const base = 'https://app.example';
  const headers = { Authorization: 'Bearer active', 'Content-Type': 'application/json' };
  assert.equal((await dashboard(new Request(base, { method: 'POST' }))).status, 401);
  assert.equal((await dashboard(new Request(base, { method: 'POST', headers: { Authorization: 'Bearer inactive' } }))).status, 403);
  const school = await dashboard(new Request(base, { method: 'POST', headers, body: JSON.stringify({ userId: 'other' }) }));
  assert.equal(school.status, 200);
  const { data } = await school.json();
  assert.equal(data.teacher.photo_url, '/fixture-card.jpg');
  assert.equal(data.students.length, 1);
  assert.deepEqual(data.classes.map((row: any) => row.id), ['a']);
  assert.deepEqual(data.grades.map((row: any) => row.id), ['ok']);
  assert.equal(data.staffAttendance.today.scannedAt, '2026-12-21T07:20:00Z');
  const currentReads = rosters;
  assert.equal((await attendance(new Request(base + '?classId=b&date=2026-12-21', { headers }))).status, 403);
  assert.equal((await scans(new Request(base + '?classId=b&date=2026-12-21', { headers }))).status, 403);
  assert.equal(rosters, currentReads);
  const visibleScans = await scans(new Request(base + '?classId=a&date=2026-12-21', { headers }));
  assert.equal((await visibleScans.json()).data.scannedCount, 1);
  const visibleRoll = await attendance(new Request(base + '?classId=a&date=2026-12-21', { headers }));
  assert.equal(visibleRoll.status, 200);
  const record = { teacher_id: 'not-the-actor', id: 'not-an-authorized-id', student_id: 'pupil', class_id: 'a',
    academic_year_id: 'y', date: '2026-12-21', status: 'present', comment: 'note' };
  const write = (row: object) => writeAttendance(new Request(base, { method: 'POST', headers, body: JSON.stringify({ records: [row] }) }));
  assert.equal((await write({ ...record, student_id: 'other-pupil' })).status, 403);
  assert.equal((await write({ ...record, academic_year_id: 'wrong-year' })).status, 403);
  assert.equal((await write({ ...record, date: '2026-02-30' })).status, 400);
  assert.equal(writes, 0);
  assert.equal((await write(record)).status, 200);
  assert.equal(writes, 1);
  assert.equal((await render(new Request(base + '?classId=a', { headers }) as any)).status, 403);
});
