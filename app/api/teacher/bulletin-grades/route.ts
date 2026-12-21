import { createHash, randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getAdminClient, hasSupabaseAdminConfig } from '@/lib/terminalAuth';
import {
  activeAssignment, gradeScores, GRADE_FIELDS, officialSubjectForAssignment, parseGradeChanges,
} from '@/lib/teacherBulletinGrades';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const columns = GRADE_FIELDS.join(',') as 'inter1,inter2,inter3,dev,compo';
const respond = (body: object, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store' },
});
const fail = (message: string, status: number) => respond({ success: false, message }, status);
const conflict = () => fail('Une note a chang\u00e9 depuis l\u2019ouverture. Rechargez le relev\u00e9 avant de r\u00e9essayer.', 409);

async function identity(request: Request) {
  if (!hasSupabaseAdminConfig()) return { response: fail('Configuration Supabase manquante.', 500) } as const;
  const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token) return { response: fail('Reconnectez-vous \u00e0 votre espace enseignant.', 401) } as const;
  const supabase = getAdminClient();
  const auth = await supabase.auth.getUser(token);
  if (auth.error || !auth.data.user) return { response: fail('Session expir\u00e9e. Reconnectez-vous.', 401) } as const;
  const { data, error } = await supabase.from('teacher_profiles')
    .select('id, users!inner(status)').eq('user_id', auth.data.user.id)
    .eq('users.status', 'active').eq('staff_role', 'teacher').eq('status', 'active').maybeSingle();
  if (error) return { response: fail('Impossible de v\u00e9rifier votre profil.', 500) } as const;
  if (!data) return { response: fail('Aucun profil enseignant actif.', 403) } as const;
  return { supabase, teacherId: data.id } as const;
}

type Scope = { classId: string; academicYearId: string; subjectId: string; period: 'semestre1' | 'semestre2' };
type Context = { supabase: ReturnType<typeof getAdminClient>; teacherId: string };
type Assignment = Omit<Scope, 'period'> & { className: string; academicYearName: string; subjectName: string; includedInBulletin: boolean };
const one = <T>(value: T | T[] | null) => Array.isArray(value) ? value[0] : value;
const validId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 128 && v.trim() === v;

function scopeOf(value: Record<string, unknown>): Scope | null {
  const { classId, academicYearId, subjectId, period } = value;
  return validId(classId) && validId(academicYearId) && validId(subjectId)
    && (period === 'semestre1' || period === 'semestre2') ? { classId, academicYearId, subjectId, period } : null;
}

async function assigned(context: Context, scope?: Scope): Promise<Assignment[]> {
  let q = context.supabase.from('class_assignments')
    .select('subject,class_id,academic_year_id,start_date,end_date,classes!inner(name,academic_year_id),academic_years!inner(name)')
    .eq('teacher_id', context.teacherId);
  if (scope) q = q.eq('class_id', scope.classId).eq('academic_year_id', scope.academicYearId);
  const { data, error } = await q;
  if (error) throw error;
  const result = new Map<string, Assignment>();
  for (const r of data) {
    const cls = one(r.classes), year = one(r.academic_years);
    if (!cls || !year || cls.academic_year_id !== r.academic_year_id
      || !activeAssignment(r.start_date, r.end_date)) continue;
    const subject = officialSubjectForAssignment(r.subject);
    const label = r.subject.trim();
    if (!label) continue;
    const customKey = label.normalize('NFKC').replace(/\s+/g, ' ').toLowerCase();
    const subjectId = subject?.id ?? 'custom-' + createHash('sha256').update(customKey).digest('hex');
    if (scope && subjectId !== scope.subjectId) continue;
    const item = { classId: r.class_id, className: cls.name, academicYearId: r.academic_year_id,
      academicYearName: year.name, subjectId, subjectName: subject?.name ?? label, includedInBulletin: Boolean(subject) };
    result.set(JSON.stringify([item.academicYearId, item.classId, item.subjectId]), item);
  }
  return [...result.values()].sort((a, b) => b.academicYearName.localeCompare(a.academicYearName)
    || a.className.localeCompare(b.className, 'fr') || a.subjectName.localeCompare(b.subjectName, 'fr'));
}

const gradeKey = (scope: Scope) => ({
  class_id: scope.classId, academic_year_id: scope.academicYearId, subject_id: scope.subjectId, period: scope.period,
});

export async function GET(request: Request) {
  try {
    const ctx = await identity(request);
    if (ctx.response) return ctx.response;
    const params = new URL(request.url).searchParams;
    if (![...params.keys()].length) return respond({ success: true, assignments: await assigned(ctx) });
    const scope = scopeOf(Object.fromEntries(params));
    if (!scope) return fail('Classe, ann\u00e9e, p\u00e9riode ou mati\u00e8re invalide.', 400);
    if (!(await assigned(ctx, scope)).length) return fail('Cette mati\u00e8re ne vous est pas attribu\u00e9e dans cette classe.', 403);
    const enrollments = await ctx.supabase.from('student_enrollments')
      .select('student_id,students!inner(id,matricule,users(first_name,last_name))')
      .eq('class_id', scope.classId).eq('academic_year_id', scope.academicYearId)
      .or('status.eq.active,status.is.null');
    if (enrollments.error) throw enrollments.error;
    if (!enrollments.data.length) return respond({ success: true, students: [] });
    const ids = [...new Set(enrollments.data.map(r => r.student_id))];
    const notes = await ctx.supabase.from('bulletin_grades')
      .select('student_id,inter1,inter2,inter3,dev,compo').match(gradeKey(scope)).in('student_id', ids);
    if (notes.error) throw notes.error;
    const gradeMap = new Map(notes.data.map(row => [row.student_id, row]));
    const students = new Map(enrollments.data.map(row => {
      const student = one(row.students), user = one(student?.users ?? null);
      return [row.student_id, { id: row.student_id, firstName: user?.first_name ?? '',
        lastName: user?.last_name ?? '', matricule: student?.matricule ?? '',
        grades: gradeScores(gradeMap.get(row.student_id)) }] as const;
    }));
    return respond({ success: true, students: [...students.values()].sort(
      (a, b) => a.lastName.localeCompare(b.lastName, 'fr') || a.firstName.localeCompare(b.firstName, 'fr')) });
  } catch {
    return fail('Impossible de charger la saisie des notes.', 500);
  }
}

export async function PUT(request: Request) {
  try {
    const ctx = await identity(request);
    if (ctx.response) return ctx.response;
    const body = await request.json().catch(() => null);
    const scope = body && typeof body === 'object' ? scopeOf(body) : null;
    if (!scope || !validId(body.studentId)) return fail('Classe, mati\u00e8re, p\u00e9riode ou \u00e9l\u00e8ve invalide.', 400);
    const changes = parseGradeChanges(body.changes);
    if (!changes) return fail('Saisissez une note entre 0 et le bar\u00e8me choisi, ou laissez la case vide.', 400);
    if (!(await assigned(ctx, scope)).length) return fail('Cette mati\u00e8re ne vous est pas attribu\u00e9e dans cette classe.', 403);
    const key = { ...gradeKey(scope), student_id: body.studentId };
    const enrollment = await ctx.supabase.from('student_enrollments').select('student_id')
      .eq('student_id', key.student_id).eq('class_id', key.class_id).eq('academic_year_id', key.academic_year_id)
      .or('status.eq.active,status.is.null').limit(1).maybeSingle();
    if (enrollment.error) throw enrollment.error;
    if (!enrollment.data) return fail('Cet \u00e9l\u00e8ve n\u2019est pas inscrit dans cette classe pour cette ann\u00e9e.', 403);
    const current = await ctx.supabase.from('bulletin_grades').select(columns).match(key).maybeSingle();
    if (current.error) throw current.error;
    const previous = gradeScores(current.data);
    const fields = GRADE_FIELDS.filter(field => Object.prototype.hasOwnProperty.call(changes.grades, field));
    if (fields.some(field => previous[field] !== changes.previous[field])) return conflict();
    if (fields.every(field => previous[field] === changes.grades[field])) return respond({ success: true, grades: previous });
    if (!current.data) {
      const inserted = await ctx.supabase.from('bulletin_grades')
        .insert({ id: randomUUID(), ...key, ...changes.grades }).select(columns).single();
      if (inserted.error?.code === '23505') return conflict();
      if (inserted.error) throw inserted.error;
      return respond({ success: true, grades: gradeScores(inserted.data) });
    }
    let update = ctx.supabase.from('bulletin_grades')
      .update({ ...changes.grades, updated_at: new Date().toISOString() }).match(key);
    for (const field of fields) {
      const old = previous[field];
      update = old === null ? update.is(field, null) : update.eq(field, old);
    }
    const updated = await update.select(columns).maybeSingle();
    if (updated.error) throw updated.error;
    if (!updated.data) return conflict();
    return respond({ success: true, grades: gradeScores(updated.data) });
  } catch {
    return fail('Impossible d\u2019enregistrer ces notes.', 500);
  }
}
