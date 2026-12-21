import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseGradeChanges, type GradeScores } from '../lib/teacherBulletinGrades';

test('teacher scale converts to /20, preserves zero and blank, rejects invalid fields and ranges', () => {
  const result = parseGradeChanges({
    inter1: { score: 2, outOf: 10, previous: null },
    dev: { score: 11, outOf: 15, previous: 0 },
    inter2: { score: 0, outOf: 10, previous: null },
    compo: { score: null, outOf: 20, previous: 8 },
  });
  assert.deepEqual(result?.grades, { inter1: 4, dev: 14.67, inter2: 0, compo: null });
  assert.deepEqual(result?.previous, { inter1: null, dev: 0, inter2: null, compo: 8 });
  for (const value of [
    { inter1: { score: 11, outOf: 10, previous: null } },
    { inter1: { score: 0, outOf: 0, previous: null } },
    { inter1: { score: -1, outOf: 20, previous: null } },
    { inter1: { score: 4, outOf: 20 } },
    { inter1: { score: 0, outOf: 1001, previous: null } },
    { appreciation: { score: 4, outOf: 20, previous: null } },
  ]) assert.equal(parseGradeChanges(value), null);
});

test('teacher endpoint scopes reads and writes and updates only selected cells', async (t) => {
  const assignment = {
    class_id: 'class-a', academic_year_id: 'year-a', start_date: '2020-01-01T00:00:00Z', end_date: null,
    classes: { name: '6e A', academic_year_id: 'year-a' }, academic_years: { name: 'Year A' },
  };
  const initial = { student_id: 'pupil-a', inter1: null, inter2: 9, inter3: null, dev: 14, compo: 15 };
  let notes = { ...initial };
  let customNotes: (GradeScores & { student_id: string }) | null = null;
  let writes = 0;
  let rosterReads = 0;
  let lastSubject = '';
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    assert.equal(url.origin, 'https://school.example');
    const p = url.searchParams;
    const auth = new Headers(init?.headers).get('authorization');
    if (url.pathname === '/auth/v1/user') {
      if (auth === 'Bearer expired') return Response.json({}, { status: 401 });
      return Response.json({ id: auth === 'Bearer suspended' ? 'suspended-account' : 'teacher-account' });
    }
    switch (url.pathname) {
      case '/rest/v1/teacher_login_accounts': return Response.json([]);
      case '/rest/v1/teacher_profiles':
        assert.equal(p.get('users.status'), 'eq.active');
        assert.equal(p.get('staff_role'), 'eq.teacher');
        assert.equal(p.get('status'), 'eq.active');
        return Response.json(p.get('user_id') === 'eq.teacher-account' ? [{ id: 'teacher-profile' }] : []);
      case '/rest/v1/class_assignments':
        assert.equal(p.get('teacher_id'), 'eq.teacher-profile');
        return Response.json(p.get('class_id') && p.get('class_id') !== 'eq.class-a' || p.get('academic_year_id') && p.get('academic_year_id') !== 'eq.year-a' ? [] : [
          { ...assignment, subject: 'matematique , ' },
          { ...assignment, subject: 'Arabe' },
          { ...assignment, subject: 'EPS', end_date: '2021-01-01T00:00:00Z' },
          { ...assignment, subject: 'PCT', classes: { ...assignment.classes, academic_year_id: 'other-year' } },
        ]);
      case '/rest/v1/student_enrollments':
        rosterReads++;
        assert.equal(p.get('class_id'), 'eq.class-a');
        assert.equal(p.get('academic_year_id'), 'eq.year-a');
        assert.equal(p.get('or'), '(status.eq.active,status.is.null)');
        return Response.json(p.get('student_id') && p.get('student_id') !== 'eq.pupil-a' ? [] : [
          { student_id: 'pupil-a', students: { id: 'pupil-a', matricule: 'FAKE', users: { first_name: 'Test', last_name: 'Pupil' } } },
        ]);
      case '/rest/v1/bulletin_grades':
        if (init?.method === 'POST') {
          const row = JSON.parse(String(init.body));
          assert.match(row.subject_id, /^custom-/);
          assert.equal(row.class_id, 'class-a');
          assert.equal(row.academic_year_id, 'year-a');
          assert.equal(row.student_id, 'pupil-a');
          assert.equal(row.period, 'semestre1');
          customNotes = { student_id: row.student_id, inter1: row.inter1, inter2: null, inter3: null, dev: null, compo: null };
          writes++;
          return Response.json(customNotes, { status: 201 });
        }
        lastSubject = p.get('subject_id') ?? '';
        assert.ok(lastSubject === 'eq.math' || lastSubject.startsWith('eq.custom-'));
        assert.equal(p.get('period'), 'eq.semestre1');
        assert.equal(p.get('class_id'), 'eq.class-a');
        assert.equal(p.get('academic_year_id'), 'eq.year-a');
        if (init?.method === 'PATCH') {
          writes++;
          assert.equal(p.get('student_id'), 'eq.pupil-a');
          assert.equal(p.get('inter1'), 'is.null');
          assert.deepEqual(Object.keys(JSON.parse(String(init.body))).sort(), ['inter1', 'updated_at']);
          notes = { ...notes, inter1: JSON.parse(String(init.body)).inter1 };
          return Response.json(notes);
        }
        return Response.json(lastSubject === 'eq.math' ? [notes] : (customNotes ? [customNotes] : []));
    }
    throw Error(url.pathname);
  });
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://school.example';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-key-only';
  const { GET, PUT } = await import('../app/api/teacher/bulletin-grades/route');
  const origin = 'https://app.example/api/teacher/bulletin-grades';
  const scope = { classId: 'class-a', academicYearId: 'year-a', subjectId: 'math', period: 'semestre1' };
  const headers = { Authorization: 'Bearer valid', 'Content-Type': 'application/json' };
  const request = (body: object) => new Request(origin, { headers, method: 'PUT', body: JSON.stringify(body) });
  assert.equal((await GET(new Request(origin, { headers: { Cookie: 'userId=teacher-account' } }))).status, 401);
  assert.equal((await GET(new Request(origin, { headers: { Authorization: 'Bearer expired' } }))).status, 401);
  assert.equal((await GET(new Request(origin, { headers: { Authorization: 'Bearer suspended' } }))).status, 403);
  const list = await GET(new Request(origin, { headers }));
  assert.equal(list.headers.get('cache-control'), 'private, no-store');
  const { assignments } = await list.json();
  assert.equal(assignments.length, 2);
  assert.equal(assignments.find((a: { subjectId: string }) => a.subjectId === 'math')?.includedInBulletin, true);
  const arabic = assignments.find((a: { subjectName: string }) => a.subjectName === 'Arabe');
  assert.equal(arabic.includedInBulletin, false);
  for (const override of [{ subjectId: 'eps' }, { subjectId: 'pct' }, { classId: 'class-b' }, { academicYearId: 'year-b' }]) {
    assert.equal((await GET(new Request(origin + '?' + new URLSearchParams({ ...scope, ...override }), { headers }))).status, 403);
  }
  assert.equal(rosterReads, 0);
  const custom = await GET(new Request(origin + '?' + new URLSearchParams({ ...scope, subjectId: arabic.subjectId }), { headers }));
  assert.equal(custom.status, 200);
  assert.equal(lastSubject, 'eq.' + arabic.subjectId);
  const gradeList = await GET(new Request(origin + '?' + new URLSearchParams(scope), { headers }));
  assert.equal(gradeList.status, 200);
  assert.equal((await gradeList.json()).students[0].grades.dev, 14);
  const body = { ...scope, studentId: 'pupil-a', changes: { inter1: { score: 2, outOf: 10, previous: null } } };
  assert.equal((await PUT(request({ ...body, studentId: 'pupil-b' }))).status, 403);
  assert.equal((await PUT(request({ ...body, subjectId: 'eps' }))).status, 403);
  assert.equal(writes, 0);
  const saved = await PUT(request(body));
  assert.equal(saved.status, 200);
  assert.deepEqual((await saved.json()).grades, { inter1: 4, inter2: 9, inter3: null, dev: 14, compo: 15 });
  assert.equal((await PUT(request(body))).status, 409);
  assert.equal(writes, 1);
  const savedCustom = await PUT(request({ ...body, subjectId: arabic.subjectId }));
  assert.equal(savedCustom.status, 200);
  assert.deepEqual((await savedCustom.json()).grades, { inter1: 4, inter2: null, inter3: null, dev: null, compo: null });
  assert.equal(writes, 2);
});
