import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTeacherSubjects, splitTeacherSubjects } from '../lib/teacherSubjects';

test('one comma-separated entry per subject, duplicates and trailing comma cleaned', () => {
  const input = ' Math\u00e9matiques, anglais, , Arabe, ';
  assert.deepEqual(splitTeacherSubjects(input), ['Math\u00e9matiques','anglais','Arabe']);
  assert.deepEqual(parseTeacherSubjects([input, 'mathematiques, Informatique']), ['Math\u00e9matiques','anglais','Arabe','Informatique']);
  assert.equal(parseTeacherSubjects([', ,']), null);
  assert.equal(parseTeacherSubjects(['Maths,' + 'a'.repeat(81)]), null);
  assert.equal(parseTeacherSubjects([Array.from({length:41}, (_, i) => 'M' + i).join(',')]), null);
});

test('admin assignment stores only one listed profile subject and uses the class year', async (t) => {
  const inserts: Record<string, unknown>[] = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    assert.equal(url.origin, 'https://school.example');
    const p = url.searchParams;
    switch (url.pathname) {
      case '/auth/v1/user': return Response.json({ id: 'fake-admin' });
      case '/rest/v1/admins': return Response.json([{ school_id: 'school-a' }]);
      case '/rest/v1/teacher_profiles':
        assert.equal(p.get('school_id'), 'eq.school-a');
        return Response.json(p.get('id') === 'eq.teacher-a' ? [{ subjects: ['Math\u00e9matiques, Arabe', 'Anglais'] }] : []);
      case '/rest/v1/classes':
        return Response.json(['class-a','class-b','class-c','class-old'].filter(id => (p.get('id')||'').includes(id))
          .map(id => ({ id, academic_year_id: id === 'class-old' ? 'year-old' : 'year-a' })));
      case '/rest/v1/class_assignments':
        if (init?.method === 'POST') {
          const rows = JSON.parse(String(init.body));
          inserts.push(...rows);
          return Response.json(rows, { status: 201 });
        }
        assert.equal(p.get('teacher_id'), 'eq.teacher-a');
        assert.match(p.get('class_id') || '', /^in\./);
        assert.equal(p.get('academic_year_id'), 'eq.year-a');
        return Response.json([{ subject: ' matematique , ', class_id: 'class-a' }, ...inserts]);
      default: throw Error(url.pathname);
    }
  });
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://school.example';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-only';
  const { POST } = await import('../app/api/admin/class-assignments/route');
  const base = { teacherId: 'teacher-a', classId: 'class-a' };
  const assign = (data: object) => POST(new Request('https://app.example/api/admin/class-assignments', {
    method: 'POST', headers: { Authorization: 'Bearer fictitious', 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...base, ...data }),
  }));
  assert.equal((await assign({ subject: 'Physique' })).status, 400);
  assert.equal((await assign({ subject: 'Arabe, Anglais' })).status, 400);
  assert.equal((await assign({ subject: 'Arabe', academicYearId: 'year-b' })).status, 400);
  assert.equal((await assign({ teacherId: 'teacher-b', subject: 'Arabe' })).status, 404);
  assert.equal((await assign({ subject: 'MATHEMATIQUES' })).status, 409);
  assert.equal(inserts.length, 0);
  assert.equal((await assign({ subject: 'arabe' })).status, 200);
  assert.equal(inserts[0].subject, 'Arabe');
  assert.equal(inserts[0].academic_year_id, 'year-a');
  assert.equal((await assign({ subject: 'Arabe' })).status, 409);
  assert.equal((await assign({ subject: 'Anglais', academicYearId: 'year-a' })).status, 200);
  assert.equal(inserts.length, 2);
  const batch = (classIds: string[]) => assign({ classId: undefined, classIds, subject: 'Arabe' });
  assert.equal((await batch(['class-a','class-old'])).status, 400);
  assert.equal((await batch(['class-a','missing'])).status, 404);
  assert.equal(inserts.length, 2);
  const result = await batch(['class-a','class-b','class-c','class-b']);
  assert.equal(result.status, 200);
  const data = await result.json();
  assert.equal(data.skippedCount, 1);
  assert.equal(data.addedCount, 2);
  assert.deepEqual(inserts.slice(2).map(r=>r.class_id), ['class-b','class-c']);
  assert.equal((await (await batch(['class-a','class-b'])).json()).addedCount, 0);
  assert.equal(inserts.length, 4);
});
